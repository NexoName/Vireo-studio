import { clamp, drawImageCover, roundedRectPath } from '../../utils/canvas.js';
import { createSeededRandom } from '../../utils/random.js';
import { FONT_STACKS, fontString, layoutLines, measureLine } from '../../utils/text.js';
import { splitGraphemes } from '../../utils/unicode.js';
import { drawCredit } from '../shared/credit.js';
import { getChatTheme } from './state.js';

/** Canvas renderer for realistic chat memes. */

export const CHAT_WIDTH = 1080;
export const CHAT_HEIGHT = 1350;
export const CHAT_FIT_WIDTH = 430;

const CHAT_THEMES = {
  night: {
    background: '#0b141a',
    header: '#1f2c34',
    headerText: '#e9edef',
    headerMuted: '#a5b7c1',
    input: '#2a3942',
    inputText: '#8696a0',
    themBubble: '#202c33',
    themText: '#e9edef',
    meBubble: '#005c4b',
    meText: '#f4fff9',
    meta: '#8696a0',
    meMeta: 'rgba(244, 255, 249, 0.66)',
    pattern: 'rgba(233, 237, 239, 0.055)',
    tint: 'rgba(7, 14, 18, 0.5)',
  },
  daylight: {
    background: '#efeae2',
    header: '#ffffff',
    headerText: '#111b21',
    headerMuted: '#667781',
    input: '#ffffff',
    inputText: '#8696a0',
    themBubble: '#ffffff',
    themText: '#111b21',
    meBubble: '#d9fdd3',
    meText: '#111b21',
    meta: '#667781',
    meMeta: 'rgba(17, 27, 33, 0.56)',
    pattern: 'rgba(17, 27, 33, 0.05)',
    tint: 'rgba(250, 246, 238, 0.55)',
  },
  sage: {
    background: '#e6efe4',
    header: '#f7fbf4',
    headerText: '#1c2a1c',
    headerMuted: '#5e6f5e',
    input: '#ffffff',
    inputText: '#7b8c7b',
    themBubble: '#ffffff',
    themText: '#1c2a1c',
    meBubble: '#cde7c3',
    meText: '#162416',
    meta: '#5e6f5e',
    meMeta: 'rgba(22, 36, 22, 0.56)',
    pattern: 'rgba(28, 42, 28, 0.06)',
    tint: 'rgba(244, 250, 240, 0.55)',
  },
  lilac: {
    background: '#efe9f7',
    header: '#faf6ff',
    headerText: '#241a33',
    headerMuted: '#736287',
    input: '#ffffff',
    inputText: '#8c7ba1',
    themBubble: '#ffffff',
    themText: '#241a33',
    meBubble: '#dccbff',
    meText: '#1d1230',
    meta: '#736287',
    meMeta: 'rgba(29, 18, 48, 0.56)',
    pattern: 'rgba(36, 26, 51, 0.06)',
    tint: 'rgba(250, 246, 255, 0.55)',
  },
};

export function initialsForContact(name) {
  const words = String(name ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return splitGraphemes(words[0]).slice(0, 2).join('').toUpperCase();
  return `${splitGraphemes(words[0])[0] ?? ''}${splitGraphemes(words[1])[0] ?? ''}`.toUpperCase();
}

export function renderChat(ctx, W, H, state, wallpaper) {
  const theme = CHAT_THEMES[getChatTheme(state.theme).id] ?? CHAT_THEMES.night;
  const rng = createSeededRandom(`chat-pattern|${state.contactName || 'chat'}|${state.theme}`);

  // Background and wallpaper
  ctx.fillStyle = theme.background;
  ctx.fillRect(0, 0, W, H);
  if (wallpaper) {
    ctx.save();
    drawImageCover(ctx, wallpaper, 0, 0, W, H);
    ctx.fillStyle = theme.tint;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  } else {
    ctx.save();
    ctx.fillStyle = theme.pattern;
    ctx.strokeStyle = theme.pattern;
    ctx.lineWidth = W * 0.0035;
    for (let index = 0; index < 34; index += 1) {
      const x = rng() * W;
      const y = rng() * H;
      const size = W * (0.012 + rng() * 0.026);
      const kind = Math.floor(rng() * 4);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((rng() - 0.5) * 1.4);
      if (kind === 0) {
        ctx.beginPath();
        ctx.arc(0, 0, size, 0, Math.PI * 2);
        ctx.stroke();
      } else if (kind === 1) {
        roundedRectPath(ctx, -size, -size, size * 2, size * 2, size * 0.45);
        ctx.stroke();
      } else if (kind === 2) {
        ctx.beginPath();
        ctx.moveTo(-size, 0);
        ctx.lineTo(size, 0);
        ctx.moveTo(0, -size);
        ctx.lineTo(0, size);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(-size, size * 0.6);
        ctx.quadraticCurveTo(0, -size * 1.1, size, size * 0.6);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  const statusBarH = H * 0.045;
  const headerH = H * 0.088;
  const footerH = H * 0.085;
  const headerTop = statusBarH;

  // Status bar
  ctx.save();
  ctx.fillStyle = theme.headerText;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = fontString({ weight: 700, size: Math.round(W * 0.027), family: FONT_STACKS.sans });
  ctx.fillText('9:41', W * 0.065, statusBarH * 0.55);
  // Signal bars, wifi arc and battery
  const rightX = W * 0.935;
  const iconY = statusBarH * 0.55;
  ctx.fillStyle = theme.headerText;
  for (let index = 0; index < 4; index += 1) {
    const barH = W * (0.008 + index * 0.0045);
    ctx.fillRect(rightX - W * 0.175 + index * W * 0.012, iconY + W * 0.012 - barH, W * 0.007, barH);
  }
  ctx.strokeStyle = theme.headerText;
  ctx.lineWidth = W * 0.0035;
  ctx.lineCap = 'round';
  for (let index = 0; index < 2; index += 1) {
    ctx.beginPath();
    ctx.arc(rightX - W * 0.105, iconY + W * 0.014, W * (0.018 + index * 0.016), Math.PI * 1.25, Math.PI * 1.75);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(rightX - W * 0.105, iconY + W * 0.014, W * 0.004, 0, Math.PI * 2);
  ctx.fill();
  roundedRectPath(ctx, rightX - W * 0.06, iconY - W * 0.014, W * 0.052, W * 0.026, W * 0.007);
  ctx.stroke();
  ctx.fillRect(rightX - W * 0.056, iconY - W * 0.01, W * 0.03, W * 0.018);
  ctx.restore();

  // Chat header
  ctx.save();
  ctx.fillStyle = theme.header;
  ctx.fillRect(0, headerTop, W, headerH);
  const headerMidY = headerTop + headerH / 2;
  // Back chevron
  ctx.strokeStyle = theme.headerText;
  ctx.lineWidth = W * 0.006;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(W * 0.085, headerMidY - W * 0.022);
  ctx.lineTo(W * 0.062, headerMidY);
  ctx.lineTo(W * 0.085, headerMidY + W * 0.022);
  ctx.stroke();

  // Avatar
  const avatarRadius = W * 0.045;
  const avatarX = W * 0.175;
  const avatarGradient = ctx.createLinearGradient(avatarX - avatarRadius, headerMidY - avatarRadius, avatarX + avatarRadius, headerMidY + avatarRadius);
  avatarGradient.addColorStop(0, '#f0a67a');
  avatarGradient.addColorStop(1, '#7c6cf2');
  ctx.fillStyle = avatarGradient;
  ctx.beginPath();
  ctx.arc(avatarX, headerMidY, avatarRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = fontString({ weight: 750, size: Math.round(avatarRadius * 0.8), family: FONT_STACKS.sans });
  ctx.fillText(initialsForContact(state.contactName), avatarX, headerMidY + 1);

  // Contact name and status
  const nameX = avatarX + avatarRadius + W * 0.028;
  const nameText = state.contactName.trim() || 'Contact';
  ctx.textAlign = 'left';
  ctx.fillStyle = theme.headerText;
  ctx.font = fontString({ weight: 750, size: Math.round(W * 0.034), family: FONT_STACKS.sans });
  let fittedName = nameText;
  const maxNameW = W - nameX - W * 0.26;
  while (splitGraphemes(fittedName).length > 1 && measureLine(ctx, fittedName) > maxNameW) {
    fittedName = splitGraphemes(fittedName).slice(0, -2).join('') + '…';
  }
  ctx.fillText(fittedName, nameX, headerMidY - W * 0.014);
  ctx.fillStyle = theme.headerMuted;
  ctx.font = fontString({ weight: 500, size: Math.round(W * 0.024), family: FONT_STACKS.sans });
  ctx.fillText(state.contactStatus.trim().slice(0, 40) || 'online', nameX, headerMidY + W * 0.026);

  // Header action icons: video camera, phone, menu dots
  const actionsX = W * 0.81;
  ctx.strokeStyle = theme.headerText;
  ctx.lineWidth = W * 0.0055;
  roundedRectPath(ctx, actionsX - W * 0.048, headerMidY - W * 0.018, W * 0.04, W * 0.036, W * 0.009);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(actionsX - W * 0.008, headerMidY);
  ctx.lineTo(actionsX + W * 0.014, headerMidY - W * 0.016);
  ctx.lineTo(actionsX + W * 0.014, headerMidY + W * 0.016);
  ctx.closePath();
  ctx.fillStyle = theme.headerText;
  ctx.fill();
  // Phone
  ctx.beginPath();
  ctx.arc(W * 0.865, headerMidY, W * 0.018, -0.4, Math.PI * 0.9);
  ctx.stroke();
  // Menu dots
  ctx.fillStyle = theme.headerText;
  for (const offset of [-1, 0, 1]) {
    ctx.beginPath();
    ctx.arc(W * 0.93, headerMidY + offset * W * 0.016, W * 0.0045, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Footer input bar
  const footerTop = H - footerH;
  ctx.save();
  ctx.fillStyle = theme.header;
  ctx.fillRect(0, footerTop, W, footerH);
  const pillX = W * 0.055;
  const pillW = W * 0.89;
  const pillH = W * 0.082;
  const pillY = footerTop + (footerH - pillH) / 2;
  ctx.fillStyle = theme.input;
  roundedRectPath(ctx, pillX, pillY, pillW, pillH, pillH / 2);
  ctx.fill();
  ctx.fillStyle = theme.inputText;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = fontString({ weight: 500, size: Math.round(W * 0.031), family: FONT_STACKS.sans });
  ctx.fillText('Message', pillX + W * 0.046, pillY + pillH / 2 + 1);
  // Smiley and mic glyphs
  ctx.strokeStyle = theme.inputText;
  ctx.lineWidth = W * 0.004;
  ctx.beginPath();
  ctx.arc(pillX + pillW - W * 0.125, pillY + pillH / 2, W * 0.019, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(pillX + pillW - W * 0.125, pillY + pillH / 2, W * 0.009, 0.2, Math.PI - 0.2);
  ctx.stroke();
  ctx.fillStyle = theme.inputText;
  ctx.beginPath();
  ctx.arc(pillX + pillW - W * 0.07, pillY + pillH / 2, W * 0.017, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Messages
  const contentX = W * 0.045;
  const contentW = W - contentX * 2;
  const areaTop = headerTop + headerH + H * 0.024;
  const areaBottom = footerTop - H * 0.024;
  const areaH = areaBottom - areaTop;
  const maxBubbleW = contentW * 0.74;
  const padX = W * 0.026;
  const padY = W * 0.02;
  const metaSize = Math.round(W * 0.02);
  const gap = W * 0.019;
  const bubbleMessages = state.messages.filter((message) => message && (message.text.trim() || message.text === ''));

  let fontSize = Math.round(W * 0.036);
  const minFont = Math.round(W * 0.023);
  let layout = null;

  const layoutAt = (size) => {
    const lineH = size * 1.34;
    ctx.font = fontString({ weight: 500, size, family: FONT_STACKS.sans });
    const textMaxW = maxBubbleW - padX * 2;
    const items = [];
    let total = 0;
    for (const message of bubbleMessages) {
      const lines = message.text.trim() ? layoutLines(ctx, message.text, textMaxW) : [''];
      const lineWidths = lines.map((line) => measureLine(ctx, line));
      const timeWidth = message.time ? measureLineAt(ctx, message.time, Math.round(size * 0.62)) + (message.sender === 'me' ? size * 1.1 : 0) : 0;
      const contentWidth = Math.max(timeWidth, ...lineWidths);
      const bubbleW = Math.min(maxBubbleW, Math.max(size * 2.2, contentWidth + padX * 2));
      const bubbleH = padY * 2 + lines.length * lineH + (message.time ? metaSize * 1.35 : 0) + size * 0.15;
      items.push({ message, lines, lineH, size, bubbleW, bubbleH });
      total += bubbleH;
    }
    if (bubbleMessages.length > 1) total += gap * (bubbleMessages.length - 1);
    return { items, total, lineH, size };
  };

  while (fontSize >= minFont) {
    const candidate = layoutAt(fontSize);
    if (candidate.total <= areaH) {
      layout = candidate;
      break;
    }
    fontSize -= 2;
  }
  if (!layout) layout = layoutAt(minFont);
  if (layout.total > areaH) {
    // Extremely long chats: clip inside the message area instead of overlapping the header or footer.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, areaTop, W, areaH);
    ctx.clip();
  }

  let cursorY = areaTop;
  for (const item of layout.items) {
    const { message, lines, lineH, size, bubbleW, bubbleH } = item;
    const isMe = message.sender === 'me';
    const x = isMe ? contentX + contentW - bubbleW : contentX;
    ctx.save();
    ctx.fillStyle = isMe ? theme.meBubble : theme.themBubble;
    roundedRectPath(ctx, x, cursorY, bubbleW, bubbleH, W * 0.024);
    ctx.fill();

    ctx.fillStyle = isMe ? theme.meText : theme.themText;
    ctx.font = fontString({ weight: 500, size, family: FONT_STACKS.sans });
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    lines.forEach((line, index) => {
      ctx.fillText(line, x + padX, cursorY + padY + size * 0.92 + index * lineH);
    });

    if (message.time) {
      const timeY = cursorY + bubbleH - padY * 0.62 - metaSize * 0.4;
      ctx.fillStyle = isMe ? theme.meMeta : theme.meta;
      ctx.font = fontString({ weight: 500, size: Math.round(size * 0.62), family: FONT_STACKS.sans });
      ctx.textAlign = 'right';
      const timeText = message.time;
      const timeX = x + bubbleW - padX - (isMe ? size * 0.95 : 0);
      ctx.fillText(timeText, timeX, timeY);
      if (isMe) {
        drawTicks(ctx, timeX + size * 0.32, timeY - size * 0.3, size * 0.52, theme.meMeta);
      }
    }
    ctx.restore();
    cursorY += bubbleH + gap;
  }

  if (state.typing) {
    const bubbleW = W * 0.175;
    const bubbleH = W * 0.082;
    const x = contentX;
    const y = Math.min(cursorY, areaBottom - bubbleH);
    ctx.save();
    ctx.fillStyle = theme.themBubble;
    roundedRectPath(ctx, x, y, bubbleW, bubbleH, W * 0.024);
    ctx.fill();
    ctx.fillStyle = theme.meta;
    for (let index = 0; index < 3; index += 1) {
      ctx.beginPath();
      ctx.arc(x + bubbleW * 0.3 + index * bubbleW * 0.2, y + bubbleH / 2 + Math.sin(index * 0.9) * W * 0.004, W * 0.0085, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  if (layout.total > areaH) ctx.restore();

  drawCredit(ctx, W, H, state, { bg: theme.header, fg: theme.headerText }, { margin: Math.round(W * 0.025) });
}

function measureLineAt(ctx, text, size) {
  const previous = ctx.font;
  ctx.font = fontString({ weight: 500, size, family: FONT_STACKS.sans });
  const width = measureLine(ctx, text);
  ctx.font = previous;
  return width;
}

function drawTicks(ctx, x, y, size, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.5, size * 0.14);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let index = 0; index < 2; index += 1) {
    const offset = index * size * 0.34;
    ctx.beginPath();
    ctx.moveTo(x + offset - size * 0.28, y);
    ctx.lineTo(x + offset - size * 0.08, y + size * 0.22);
    ctx.lineTo(x + offset + size * 0.48, y - size * 0.34);
    ctx.stroke();
  }
  ctx.restore();
}

export { clamp };
