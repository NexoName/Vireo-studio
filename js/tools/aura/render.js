import { drawFittedLines, roundedRectPath } from '../../utils/canvas.js';
import { FONT_STACKS, fitText, fontString, measureLine } from '../../utils/text.js';
import { drawCredit } from '../shared/credit.js';

/** Canvas rendering helpers for the Aura Receipt and Aura Card formats. */

export function auraDimensions(format) {
  return format === 'card'
    ? { width: 1080, height: 1350, fitWidth: 470 }
    : { width: 1080, height: 1500, fitWidth: 430 };
}

const RECEIPT_THEMES = {
  midnight: { paper: '#111116', ink: '#f4f0e6', muted: 'rgba(244, 240, 230, 0.62)', rule: 'rgba(244, 240, 230, 0.28)' },
  cream: { paper: '#f4ead6', ink: '#1b1712', muted: 'rgba(27, 23, 18, 0.62)', rule: 'rgba(27, 23, 18, 0.28)' },
  acid: { paper: '#d7f36b', ink: '#12170a', muted: 'rgba(18, 23, 10, 0.64)', rule: 'rgba(18, 23, 10, 0.28)' },
};

function drawDashedRule(ctx, x1, x2, y, color, width) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash([width * 3, width * 2.4]);
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
  ctx.restore();
}

function row(ctx, label, value, x, y, maxWidth, theme, sizes) {
  ctx.save();
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = theme.muted;
  ctx.font = fontString({ weight: 600, size: sizes.label, family: FONT_STACKS.mono });
  ctx.fillText(label, x, y);
  const valueX = x + maxWidth * 0.34;
  const fitted = fitText(ctx, String(value), {
    maxWidth: maxWidth * 0.66,
    maxLines: 1,
    maxFontSize: sizes.value,
    minFontSize: sizes.minValue,
    weight: 650,
    family: FONT_STACKS.mono,
    lineHeight: 1.2,
  });
  drawFittedLines(ctx, fitted, { x: valueX, y, align: 'left', fillStyle: theme.ink });
  ctx.restore();
  return fitted.lines.length;
}

function drawBarcode(ctx, x, y, width, height, seed, color) {
  ctx.save();
  ctx.fillStyle = color;
  let cursor = x;
  let hasher = 7;
  for (const character of String(seed)) hasher = (hasher * 31 + character.charCodeAt(0)) >>> 0;
  while (cursor < x + width - 2) {
    hasher = (hasher * 1664525 + 1013904223) >>> 0;
    const bar = 2 + (hasher % Math.max(3, Math.round(height * 0.16)));
    const gap = 2 + ((hasher >>> 9) % 5);
    ctx.fillRect(cursor, y, Math.min(bar, x + width - cursor), height);
    cursor += bar + gap;
  }
  ctx.restore();
}

function renderReceipt(ctx, W, H, state, aura) {
  const theme = RECEIPT_THEMES[state.theme] ?? RECEIPT_THEMES.midnight;
  const margin = W * 0.095;
  const innerW = W - margin * 2;

  // Paper with subtle edge bands
  ctx.fillStyle = '#07070a';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = theme.paper;
  ctx.fillRect(W * 0.045, 0, W * 0.91, H);
  ctx.save();
  ctx.fillStyle = theme.rule;
  for (let index = 0; index < 2; index += 1) {
    const lineY = H * (0.06 + index * 0.8);
    ctx.fillRect(W * 0.045, lineY, W * 0.91, 2);
  }
  ctx.restore();

  const sizes = {
    top: Math.round(W * 0.022),
    title: Math.round(W * 0.07),
    label: Math.round(W * 0.02),
    value: Math.round(W * 0.026),
    minValue: Math.round(W * 0.018),
    body: Math.round(W * 0.021),
  };
  let y = H * 0.075;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = aura.colors[0];
  ctx.font = fontString({ weight: 750, size: sizes.top, family: FONT_STACKS.mono });
  ctx.fillText('✦ VIREO AURA ✦', W / 2, y);
  ctx.fillStyle = theme.ink;
  ctx.font = fontString({ weight: 800, size: sizes.title, family: FONT_STACKS.mono });
  ctx.fillText('AURA RECEIPT', W / 2, y + sizes.title * 1.15);
  ctx.font = fontString({ weight: 600, size: sizes.body, family: FONT_STACKS.mono });
  ctx.fillStyle = theme.muted;
  ctx.fillText(`NO. ${aura.serial} · ${state.theme.toUpperCase()}`, W / 2, y + sizes.title * 1.15 + sizes.body * 2);
  ctx.restore();
  y += sizes.title * 1.15 + sizes.body * 3.4;
  drawDashedRule(ctx, margin, W - margin, y, theme.rule, Math.max(2, W * 0.002));
  y += H * 0.045;

  row(ctx, 'RECEIVER', aura.subject, margin, y, innerW, theme, sizes);
  y += H * 0.042;
  row(ctx, 'VIBE', aura.vibeLabel, margin, y, innerW, theme, sizes);
  y += H * 0.042;
  row(ctx, 'ELEMENT', aura.element, margin, y, innerW, theme, sizes);
  y += H * 0.042;
  row(ctx, 'PLANET', aura.planet, margin, y, innerW, theme, sizes);
  y += H * 0.052;

  // Aura headline block
  ctx.save();
  ctx.fillStyle = aura.colors[0];
  roundedRectPath(ctx, margin, y - sizes.body * 0.7, innerW, H * 0.135, W * 0.022);
  ctx.fill();
  ctx.fillStyle = '#0b0b10';
  ctx.textAlign = 'left';
  ctx.font = fontString({ weight: 750, size: sizes.label, family: FONT_STACKS.mono });
  ctx.fillText('YOUR AURA', margin + innerW * 0.065, y + sizes.body * 1.2);
  const titleFit = fitText(ctx, aura.title, {
    maxWidth: innerW * 0.87,
    maxLines: 2,
    maxFontSize: W * 0.078,
    minFontSize: W * 0.042,
    weight: 850,
    family: FONT_STACKS.mono,
    lineHeight: 1.08,
  });
  drawFittedLines(ctx, titleFit, {
    x: margin + innerW * 0.065,
    y: y + sizes.body * 1.2 + titleFit.fontSize * 1.25,
    align: 'left',
    fillStyle: '#0b0b10',
  });
  ctx.restore();
  y += H * 0.165;

  // Energy score with bar
  row(ctx, 'ENERGY', `${aura.score}%`, margin, y, innerW, theme, sizes);
  y += H * 0.034;
  const blocks = 20;
  const filled = Math.round((aura.score / 100) * blocks);
  const gap = W * 0.008;
  const blockW = (innerW - gap * (blocks - 1)) / blocks;
  ctx.save();
  for (let index = 0; index < blocks; index += 1) {
    ctx.fillStyle = index < filled ? aura.colors[1] : theme.rule;
    ctx.fillRect(margin + index * (blockW + gap), y, blockW, H * 0.018);
  }
  ctx.restore();
  y += H * 0.068;

  row(ctx, 'LUCKY NO.', String(aura.luckyNumber), margin, y, innerW, theme, sizes);
  y += H * 0.042;
  row(ctx, 'LUCKY HOUR', aura.luckyHour, margin, y, innerW, theme, sizes);
  y += H * 0.052;
  drawDashedRule(ctx, margin, W - margin, y, theme.rule, Math.max(2, W * 0.002));
  y += H * 0.045;

  ctx.save();
  ctx.fillStyle = theme.muted;
  ctx.textAlign = 'left';
  ctx.font = fontString({ weight: 650, size: sizes.label, family: FONT_STACKS.mono });
  ctx.fillText('TRAITS', margin, y);
  ctx.fillStyle = theme.ink;
  ctx.font = fontString({ weight: 600, size: sizes.body, family: FONT_STACKS.mono });
  aura.traits.forEach((trait, index) => {
    ctx.fillText(`• ${trait}`, margin, y + sizes.body * (1.9 + index * 1.65));
  });
  ctx.restore();
  y += sizes.body * 1.9 + sizes.body * 1.65 * (aura.traits.length - 1) + H * 0.04;

  drawDashedRule(ctx, margin, W - margin, y, theme.rule, Math.max(2, W * 0.002));
  y += H * 0.042;
  ctx.save();
  ctx.fillStyle = theme.muted;
  ctx.textAlign = 'left';
  ctx.font = fontString({ weight: 650, size: sizes.label, family: FONT_STACKS.mono });
  ctx.fillText('MANTRA', margin, y);
  const mantraFit = fitText(ctx, aura.mantra, {
    maxWidth: innerW,
    maxLines: 2,
    maxFontSize: sizes.value,
    minFontSize: sizes.minValue,
    weight: 600,
    family: FONT_STACKS.mono,
    lineHeight: 1.32,
  });
  drawFittedLines(ctx, mantraFit, {
    x: margin,
    y: y + mantraFit.fontSize * 1.7,
    align: 'left',
    fillStyle: theme.ink,
  });
  ctx.restore();
  y += mantraFit.lineHeight * (mantraFit.lines.length - 1) + H * 0.068;

  drawBarcode(ctx, margin, y, innerW * 0.62, H * 0.028, aura.seed, theme.rule);
  ctx.save();
  ctx.fillStyle = theme.muted;
  ctx.textAlign = 'right';
  ctx.font = fontString({ weight: 600, size: sizes.minValue, family: FONT_STACKS.mono });
  ctx.fillText('FOR FUN ONLY', W - margin, y + H * 0.02);
  ctx.fillText(`${aura.score}% ${aura.vibeLabel.toUpperCase()}`, W - margin, y + H * 0.02 + sizes.minValue * 1.7);
  ctx.restore();
  y += H * 0.052;

  ctx.save();
  ctx.fillStyle = theme.ink;
  ctx.textAlign = 'center';
  ctx.font = fontString({ weight: 700, size: sizes.body, family: FONT_STACKS.mono });
  ctx.fillText('You are exactly where you need to be.', W / 2, Math.min(H * 0.918, y + sizes.body * 1.6));
  ctx.restore();

  drawCredit(ctx, W, H, state, { bg: theme.ink, fg: theme.paper }, { margin: Math.max(30, Math.round(W * 0.04)) });
}

function renderCard(ctx, W, H, state, aura) {
  const background = ctx.createLinearGradient(0, 0, W * 0.8, H);
  background.addColorStop(0, aura.colors[2]);
  background.addColorStop(0.6, '#121019');
  background.addColorStop(1, '#08080c');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  const halo = ctx.createRadialGradient(W / 2, H * 0.36, 0, W / 2, H * 0.36, W * 0.58);
  halo.addColorStop(0, `${aura.colors[1]}66`);
  halo.addColorStop(1, `${aura.colors[1]}00`);
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  // Header
  ctx.save();
  ctx.fillStyle = 'rgba(247, 242, 232, 0.62)';
  ctx.font = fontString({ weight: 700, size: Math.round(W * 0.021), family: FONT_STACKS.sans });
  ctx.textAlign = 'left';
  ctx.fillText('VIREO AURA CARD', W * 0.07, H * 0.075);
  ctx.textAlign = 'right';
  ctx.fillText(`NO. ${aura.serial}`, W * 0.93, H * 0.075);
  ctx.restore();

  // Orb
  const orbX = W / 2;
  const orbY = H * 0.36;
  const radius = W * 0.245;
  ctx.save();
  const orb = ctx.createRadialGradient(orbX - radius * 0.3, orbY - radius * 0.35, radius * 0.1, orbX, orbY, radius);
  orb.addColorStop(0, '#fff7e8');
  orb.addColorStop(0.28, aura.colors[0]);
  orb.addColorStop(0.72, aura.colors[1]);
  orb.addColorStop(1, aura.colors[2]);
  ctx.fillStyle = orb;
  ctx.beginPath();
  ctx.arc(orbX, orbY, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
  ctx.lineWidth = W * 0.004;
  ctx.stroke();
  ctx.strokeStyle = `${aura.colors[0]}88`;
  ctx.lineWidth = W * 0.0025;
  ctx.beginPath();
  ctx.arc(orbX, orbY, radius * 1.2, -0.4, Math.PI * 1.22);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(orbX, orbY, radius * 1.36, Math.PI * 0.55, Math.PI * 1.55);
  ctx.stroke();
  ctx.restore();

  // Score badge
  ctx.save();
  ctx.fillStyle = 'rgba(10, 10, 14, 0.72)';
  roundedRectPath(ctx, orbX - W * 0.105, orbY + radius * 0.74, W * 0.21, W * 0.075, W * 0.037);
  ctx.fill();
  ctx.fillStyle = '#fffaf0';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = fontString({ weight: 800, size: Math.round(W * 0.032), family: FONT_STACKS.sans });
  ctx.fillText(`${aura.score}% ENERGY`, orbX, orbY + radius * 0.74 + W * 0.0385);
  ctx.restore();

  // Title and subject
  const titleFit = fitText(ctx, aura.title, {
    maxWidth: W * 0.84,
    maxLines: 2,
    maxFontSize: W * 0.105,
    minFontSize: W * 0.058,
    weight: 600,
    family: FONT_STACKS.display,
    lineHeight: 1.02,
  });
  const titleFirstY = H * 0.645 + titleFit.fontSize * 0.82;
  drawFittedLines(ctx, titleFit, { x: W / 2, y: titleFirstY, align: 'center', fillStyle: '#fbf6ea' });

  const subjectY = titleFirstY + titleFit.lineHeight * (titleFit.lines.length - 1) + H * 0.055;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = aura.colors[0];
  ctx.font = fontString({ weight: 700, size: Math.round(W * 0.029), family: FONT_STACKS.sans });
  ctx.fillText(`${aura.subject} · ${aura.vibeLabel} energy`, W / 2, subjectY);
  ctx.restore();

  // Trait chips
  const chipY = subjectY + H * 0.052;
  const chipFont = Math.round(W * 0.023);
  const chipHeight = chipFont * 2.2;
  const chipPad = chipFont * 0.9;
  ctx.save();
  ctx.font = fontString({ weight: 650, size: chipFont, family: FONT_STACKS.sans });
  const widths = aura.traits.map((trait) => Math.min(W * 0.82, measureLine(ctx, trait) + chipPad * 2));
  const gap = W * 0.016;
  const rows = [];
  let currentRow = [];
  let rowWidth = 0;
  widths.forEach((width, index) => {
    if (currentRow.length > 0 && rowWidth + gap + width > W * 0.86) {
      rows.push({ items: currentRow, width: rowWidth });
      currentRow = [];
      rowWidth = 0;
    }
    currentRow.push({ index, width });
    rowWidth += (currentRow.length > 1 ? gap : 0) + width;
  });
  if (currentRow.length > 0) rows.push({ items: currentRow, width: rowWidth });
  rows.forEach((itemRow, rowIndex) => {
    let cursor = (W - itemRow.width) / 2;
    const y = chipY + rowIndex * (chipHeight + gap);
    for (const item of itemRow.items) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = Math.max(1.5, W * 0.0016);
      roundedRectPath(ctx, cursor, y, item.width, chipHeight, chipHeight / 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f2ede2';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(aura.traits[item.index], cursor + item.width / 2, y + chipHeight / 2 + 1);
      cursor += item.width + gap;
    }
  });
  ctx.restore();

  const bottomY = H - H * 0.075;
  ctx.save();
  ctx.fillStyle = 'rgba(247, 242, 232, 0.68)';
  ctx.font = fontString({ weight: 600, size: Math.round(W * 0.022), family: FONT_STACKS.sans });
  ctx.textAlign = 'center';
  ctx.fillText(`Lucky ${aura.luckyNumber} · ${aura.luckyHour} · ${aura.element}`, W / 2, bottomY - W * 0.042);
  ctx.fillStyle = 'rgba(247, 242, 232, 0.46)';
  ctx.font = fontString({ weight: 500, size: Math.round(W * 0.019), family: FONT_STACKS.sans });
  ctx.fillText('For fun and good energy only.', W / 2, bottomY - W * 0.012);
  ctx.restore();

  drawCredit(ctx, W, H, state, { bg: '#0b0b10', fg: '#f7f2e8' }, { margin: Math.round(W * 0.035) });
}

export function renderAura(ctx, W, H, state, aura) {
  if (state.format === 'card') renderCard(ctx, W, H, state, aura);
  else renderReceipt(ctx, W, H, state, aura);
}
