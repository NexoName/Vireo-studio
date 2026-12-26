import { drawFittedLines, roundedRectPath } from '../../utils/canvas.js';
import { drawCredit } from '../shared/credit.js';
import { FONT_STACKS, fitText, fontString } from '../../utils/text.js';

/** Canvas card renderer for the Font Lab PNG export. */

const CREDIT_PALETTE = { bg: '#0b0b10', fg: '#f7f2e8' };

function familyForStyle(style) {
  if (style === 'monospace') return 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  if (['bold', 'italic', 'boldItalic', 'script', 'boldScript', 'fraktur', 'doubleStruck', 'smallCaps'].includes(style)) {
    return FONT_STACKS.display;
  }
  return FONT_STACKS.sans;
}

export function renderFontLabCard(ctx, W, H, state, transformedText) {
  const background = ctx.createLinearGradient(0, 0, W * 0.7, H);
  background.addColorStop(0, '#100e14');
  background.addColorStop(0.55, '#191622');
  background.addColorStop(1, '#0b0b10');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  const glow = ctx.createRadialGradient(W * 0.82, H * 0.16, 0, W * 0.82, H * 0.16, W * 0.5);
  glow.addColorStop(0, 'rgba(255, 122, 89, 0.34)');
  glow.addColorStop(1, 'rgba(255, 122, 89, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  const cool = ctx.createRadialGradient(W * 0.1, H * 0.88, 0, W * 0.1, H * 0.88, W * 0.48);
  cool.addColorStop(0, 'rgba(185, 242, 124, 0.2)');
  cool.addColorStop(1, 'rgba(185, 242, 124, 0)');
  ctx.fillStyle = cool;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  const margin = W * 0.085;
  ctx.save();
  ctx.fillStyle = '#ff7a59';
  ctx.font = fontString({ weight: 800, size: Math.round(W * 0.022), family: FONT_STACKS.sans });
  ctx.textAlign = 'left';
  ctx.fillText('VIREO FONT LAB', margin, margin);
  ctx.fillStyle = 'rgba(247, 242, 232, 0.55)';
  ctx.textAlign = 'right';
  ctx.fillText(String(state.style || 'original').toUpperCase(), W - margin, margin);
  ctx.restore();

  const panelX = margin;
  const panelY = H * 0.15;
  const panelW = W - margin * 2;
  const panelH = H * 0.7;
  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.13)';
  ctx.lineWidth = Math.max(2, W * 0.002);
  roundedRectPath(ctx, panelX, panelY, panelW, panelH, W * 0.035);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  const displayText = transformedText || ' ';
  const fitted = fitText(ctx, displayText, {
    maxWidth: panelW - W * 0.11,
    maxLines: 9,
    maxFontSize: W * 0.094,
    minFontSize: W * 0.034,
    weight: 650,
    family: familyForStyle(state.style),
    lineHeight: 1.18,
  });
  const blockHeight = fitted.lineHeight * Math.max(0, fitted.lines.length - 1);
  const centerY = panelY + panelH / 2;
  const firstBaseline = centerY - blockHeight / 2 + fitted.fontSize * 0.34;
  drawFittedLines(ctx, fitted, {
    x: W / 2,
    y: firstBaseline,
    align: 'center',
    fillStyle: '#f7f2e8',
  });

  ctx.save();
  ctx.fillStyle = 'rgba(247, 242, 232, 0.48)';
  ctx.font = fontString({ weight: 600, size: Math.round(W * 0.02), family: FONT_STACKS.sans });
  ctx.textAlign = 'left';
  ctx.fillText('Unicode text · copy or export', margin, H - margin * 0.9);
  ctx.restore();

  drawCredit(ctx, W, H, state, CREDIT_PALETTE, { margin: Math.round(W * 0.05) });
}
