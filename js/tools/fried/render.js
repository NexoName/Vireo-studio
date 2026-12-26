import { clamp, drawImageCover, roundedRectPath } from '../../utils/canvas.js';
import { pointInRect } from '../../utils/layers.js';
import { FONT_STACKS, fontString, layoutLines, measureLine } from '../../utils/text.js';
import { drawCredit } from '../shared/credit.js';

/** Canvas layout and rendering helpers for the deep-fried meme editor. */

export const EXPORT_MAX_EDGE = 1600;
export const PREVIEW_MAX_EDGE = 720;
export const PREVIEW_MAX_EDGE_LOW = 480;
export const DEFAULT_WIDTH = 1080;
export const DEFAULT_HEIGHT = 1080;
export const LAYER_MARGIN = 0.02;

export function exportDimensions(width, height) {
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    return { width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT };
  }
  const scale = Math.min(1, EXPORT_MAX_EDGE / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

export function previewSourceSize(width, height, maxEdge = PREVIEW_MAX_EDGE) {
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    return { width: 1, height: 1 };
  }
  const scale = Math.min(1, maxEdge / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

/**
 * Measure one text layer in logical canvas units. Font size is a percentage
 * of the shorter canvas edge so text keeps a similar weight across formats.
 */
export function layoutFriedLayer(ctx, layer, W, H) {
  const base = Math.min(W, H);
  const fontSize = clamp(Number(layer.fontSize) || 8, 3, 24) / 100 * base;
  const font = fontString({ weight: 900, size: fontSize, family: FONT_STACKS.heavy });
  ctx.save();
  ctx.font = font;
  const raw = String(layer.text ?? '').trim();
  const lines = raw ? layoutLines(ctx, raw, W * 0.9) : [''];
  const widths = lines.map((line) => measureLine(ctx, line));
  const width = Math.max(fontSize * 0.8, ...widths);
  const lineHeight = fontSize * 1.08;
  const height = lines.length * lineHeight;
  ctx.restore();
  const centerX = clamp(Number(layer.x) || 0.5, 0, 1) * W;
  const centerY = clamp(Number(layer.y) || 0.5, 0, 1) * H;
  const left = centerX - width / 2;
  const top = centerY - height / 2;
  return {
    font,
    fontSize,
    lines,
    lineHeight,
    width,
    height,
    left,
    top,
    centerX,
    centerY,
    bounds: {
      left: left / W,
      right: (left + width) / W,
      top: top / H,
      bottom: (top + height) / H,
      cx: centerX / W,
      cy: centerY / H,
      width: width / W,
      height: height / H,
    },
  };
}

/** Return the topmost text layer under a normalized point, or null. */
export function layerAtPoint(ctx, layers, px, py, W, H, padding = 0.008) {
  if (!Array.isArray(layers)) return null;
  for (let index = layers.length - 1; index >= 0; index -= 1) {
    const layer = layers[index];
    if (!String(layer.text ?? '').trim()) continue;
    const { bounds } = layoutFriedLayer(ctx, layer, W, H);
    const padded = {
      left: bounds.left - padding,
      right: bounds.right + padding,
      top: bounds.top - padding,
      bottom: bounds.bottom + padding,
    };
    if (pointInRect(px, py, padded)) return layer;
  }
  return null;
}

export function drawFriedBackdrop(ctx, W, H) {
  const gradient = ctx.createLinearGradient(0, 0, W, H);
  gradient.addColorStop(0, '#3a1808');
  gradient.addColorStop(0.45, '#1c0d06');
  gradient.addColorStop(1, '#0b0504');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.25, H * 0.2, 0, W * 0.25, H * 0.2, Math.max(W, H) * 0.75);
  glow.addColorStop(0, 'rgba(255, 120, 30, 0.42)');
  glow.addColorStop(0.5, 'rgba(255, 40, 10, 0.16)');
  glow.addColorStop(1, 'rgba(255, 40, 10, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  const glow2 = ctx.createRadialGradient(W * 0.85, H * 0.9, 0, W * 0.85, H * 0.9, Math.max(W, H) * 0.6);
  glow2.addColorStop(0, 'rgba(255, 210, 0, 0.25)');
  glow2.addColorStop(1, 'rgba(255, 210, 0, 0)');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, W, H);
}

function drawSelection(ctx, bounds, W, H) {
  const pad = Math.min(W, H) * 0.018;
  const x = bounds.left * W - pad;
  const y = bounds.top * H - pad;
  const width = bounds.width * W + pad * 2;
  const height = bounds.height * H + pad * 2;
  ctx.save();
  ctx.strokeStyle = '#4df0ff';
  ctx.lineWidth = Math.max(2, Math.min(W, H) * 0.0045);
  ctx.setLineDash([Math.max(8, W * 0.018), Math.max(6, W * 0.012)]);
  roundedRectPath(ctx, x, y, width, height, Math.min(W, H) * 0.018);
  ctx.stroke();
  ctx.restore();
}

export function drawFriedLayers(ctx, W, H, layers, { selectedId = null } = {}) {
  for (const layer of layers) {
    if (!String(layer.text ?? '').trim()) continue;
    const layout = layoutFriedLayer(ctx, layer, W, H);
    ctx.save();
    ctx.font = layout.font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    ctx.lineWidth = Math.max(2, layout.fontSize * 0.16);
    ctx.strokeStyle = '#120800';
    ctx.fillStyle = layer.color || '#ffffff';
    layout.lines.forEach((line, index) => {
      const lineY = layout.top + layout.lineHeight * (index + 0.5);
      if (!line) return;
      ctx.strokeText(line, layout.centerX, lineY);
      ctx.fillText(line, layout.centerX, lineY);
    });
    ctx.restore();
    if (selectedId && layer.id === selectedId) drawSelection(ctx, layout.bounds, W, H);
  }
}

export function renderFried(ctx, W, H, { layers, base = null, selectedId = null, credit = false, exportCreditState = null } = {}) {
  drawFriedBackdrop(ctx, W, H);
  if (base) drawImageCover(ctx, base, 0, 0, W, H);
  drawFriedLayers(ctx, W, H, layers, { selectedId });
  drawCredit(ctx, W, H, exportCreditState ?? { credit }, { bg: '#0b0504', fg: '#fff5e6' }, { margin: Math.round(W * 0.03) });
}
