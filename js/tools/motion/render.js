import { drawFittedLines, drawImageCover, roundedRectPath } from '../../utils/canvas.js';
import { FONT_STACKS, fitText } from '../../utils/text.js';
import { drawCredit } from '../shared/credit.js';

/** Canvas rendering helpers for the Video/GIF Caption and Greenscreen Maker. */

export const MOTION_EXPORT_MAX_EDGE = 1280;
export const MOTION_PROCESS_MAX_EDGE = 640;
export const MOTION_PROCESS_MAX_EDGE_LOW = 420;

export function motionDimensions(sourceWidth, sourceHeight) {
  const w = Number(sourceWidth);
  const h = Number(sourceHeight);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return { width: 1280, height: 720 };
  const scale = Math.min(1, MOTION_EXPORT_MAX_EDGE / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

export function motionProcessingSize(sourceWidth, sourceHeight, maxEdge = MOTION_PROCESS_MAX_EDGE) {
  const w = Number(sourceWidth);
  const h = Number(sourceHeight);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return { width: 1, height: 1 };
  const scale = Math.min(1, maxEdge / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

export function drawMotionBackdrop(ctx, W, H) {
  const gradient = ctx.createLinearGradient(0, 0, W, H);
  gradient.addColorStop(0, '#3b2a62');
  gradient.addColorStop(0.5, '#1d2547');
  gradient.addColorStop(1, '#0b1020');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.2, H * 0.22, 0, W * 0.2, H * 0.22, Math.max(W, H) * 0.7);
  glow.addColorStop(0, 'rgba(255, 122, 89, 0.4)');
  glow.addColorStop(1, 'rgba(255, 122, 89, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  const glow2 = ctx.createRadialGradient(W * 0.82, H * 0.85, 0, W * 0.82, H * 0.85, Math.max(W, H) * 0.62);
  glow2.addColorStop(0, 'rgba(122, 215, 255, 0.32)');
  glow2.addColorStop(1, 'rgba(122, 215, 255, 0)');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, W, H);
}

export function drawMotionCaption(ctx, W, H, caption, position = 'bottom') {
  const value = String(caption ?? '').replace(/\r\n?/g, '\n').trim();
  if (!value) return;
  const base = Math.min(W, H);
  const fitted = fitText(ctx, value, {
    maxWidth: W * 0.86,
    maxLines: 2,
    maxFontSize: Math.round(base * 0.072),
    minFontSize: Math.round(base * 0.03),
    weight: 850,
    family: FONT_STACKS.sans,
    lineHeight: 1.14,
  });
  if (!fitted.lines.length) return;
  const padX = fitted.fontSize * 0.55;
  const padY = fitted.fontSize * 0.34;
  const blockW = Math.min(W * 0.94, fitted.width + padX * 2);
  const blockH = fitted.height + padY * 2;
  const edge = Math.max(base * 0.045, H * 0.06);
  const blockTop = position === 'top' ? edge : H - edge - blockH;
  ctx.save();
  ctx.fillStyle = 'rgba(8, 10, 18, 0.56)';
  roundedRectPath(ctx, (W - blockW) / 2, blockTop, blockW, blockH, Math.min(blockW, blockH) * 0.2);
  ctx.fill();
  const baseline = blockTop + padY + fitted.fontSize * 0.94;
  drawFittedLines(ctx, fitted, {
    x: W / 2,
    y: baseline,
    align: 'center',
    fillStyle: '#ffffff',
    stroke: true,
    strokeStyle: 'rgba(7, 9, 16, 0.92)',
    strokeWidth: Math.max(2, fitted.fontSize * 0.16),
  });
  ctx.restore();
}

/**
 * Render one frame. The base can be a video element, ImageBitmap, image or canvas.
 * When base is null a designed placeholder is drawn, so captions still preview.
 */
export function renderMotion(ctx, W, H, { base = null, caption = '', captionPosition = 'bottom', credit = false } = {}) {
  drawMotionBackdrop(ctx, W, H);
  if (base) {
    ctx.save();
    drawImageCover(ctx, base, 0, 0, W, H);
    ctx.restore();
  }
  drawMotionCaption(ctx, W, H, caption, captionPosition);
  drawCredit(ctx, W, H, { credit }, { bg: 'rgba(8, 10, 18, 0.82)', fg: '#ffffff' }, { margin: Math.round(W * 0.03) });
}
