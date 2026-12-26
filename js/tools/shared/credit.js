import { roundedRectPath } from '../../utils/canvas.js';
import { FONT_STACKS, fontString, measureLine } from '../../utils/text.js';

export const CREDIT_TEXT = 'Made with Vireo Studio';

/**
 * Draw the optional "Made with Vireo Studio" tag. Its bottom-right corner sits
 * at (W - margin, H - margin). Tools do not reserve space for it when off.
 */
export function drawCredit(ctx, W, H, state, palette, { margin } = {}) {
  if (!state?.credit) return;
  const inset = margin ?? Math.round(W * 0.035);
  const fontSize = Math.max(12, Math.round(W * 0.014));
  const padX = fontSize * 0.8;
  const height = fontSize * 1.95;
  ctx.save();
  ctx.font = fontString({ weight: 650, size: fontSize, family: FONT_STACKS.sans });
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const textWidth = measureLine(ctx, CREDIT_TEXT);
  const x = W - inset - textWidth - padX * 2;
  const y = H - inset - height;
  ctx.globalAlpha = 0.92;
  ctx.fillStyle = palette?.bg ?? '#0b0b10';
  roundedRectPath(ctx, x, y, textWidth + padX * 2, height, height / 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = palette?.fg ?? '#f7f2e8';
  ctx.fillText(CREDIT_TEXT, x + padX, y + height / 2 + 0.5);
  ctx.restore();
}
