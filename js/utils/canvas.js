export class CanvasUnavailableError extends Error {
  constructor(message = 'Canvas is not available in this browser.') {
    super(message);
    this.name = 'CanvasUnavailableError';
    this.code = 'canvas-unavailable';
  }
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function getDevicePixelRatio(win = globalThis.window) {
  const ratio = Number(win?.devicePixelRatio);
  return Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
}

/**
 * Decide the backing-store size for a live preview. Low-performance mode uses
 * one pixel per CSS pixel and a smaller memory cap.
 */
export function computePreviewSize({
  logicalWidth,
  logicalHeight,
  containerWidth,
  devicePixelRatio = 1,
  lowPerformance = false,
} = {}) {
  const safeLogicalWidth = Math.max(1, Number(logicalWidth) || 1);
  const safeLogicalHeight = Math.max(1, Number(logicalHeight) || 1);
  const cssWidth = clamp(Number(containerWidth) || 320, 160, 760);
  const maxDpr = lowPerformance ? 1 : 2;
  const maxBacking = lowPerformance ? 1024 : 1600;
  const dpr = clamp(Number(devicePixelRatio) || 1, 1, maxDpr);
  const cssHeight = cssWidth * (safeLogicalHeight / safeLogicalWidth);
  const budgetRatio = maxBacking / Math.max(cssWidth, cssHeight);
  const pixelRatio = Math.max(0.25, Math.min(dpr, budgetRatio));
  const width = Math.max(1, Math.round(cssWidth * pixelRatio));
  const height = Math.max(1, Math.round(cssHeight * pixelRatio));
  return {
    width,
    height,
    cssWidth,
    cssHeight,
    pixelRatio,
    scaleX: width / safeLogicalWidth,
    scaleY: height / safeLogicalHeight,
  };
}

export function createCanvas(doc, width, height) {
  if (!doc || typeof doc.createElement !== 'function') {
    throw new CanvasUnavailableError();
  }
  const canvas = doc.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export function get2dContext(canvas) {
  let ctx = null;
  try {
    ctx = canvas.getContext('2d');
  } catch {
    ctx = null;
  }
  if (!ctx) throw new CanvasUnavailableError();
  return ctx;
}

export function releaseCanvas(canvas) {
  if (!canvas) return;
  try {
    canvas.width = 0;
    canvas.height = 0;
  } catch {
    // Nothing else to release.
  }
}

export function resetContext(ctx) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  ctx.lineWidth = 1;
  ctx.lineJoin = 'miter';
  ctx.lineCap = 'butt';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

export function roundedRectPath(ctx, x, y, width, height, radius) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function drawImageCover(ctx, image, x, y, width, height) {
  const sourceWidth = image.width || image.naturalWidth || image.videoWidth || 0;
  const sourceHeight = image.height || image.naturalHeight || image.videoHeight || 0;
  if (!sourceWidth || !sourceHeight) return;
  const sourceRatio = sourceWidth / sourceHeight;
  const targetRatio = width / height;
  let sx = 0;
  let sy = 0;
  let sw = sourceWidth;
  let sh = sourceHeight;
  if (sourceRatio > targetRatio) {
    sw = sourceHeight * targetRatio;
    sx = (sourceWidth - sw) / 2;
  } else {
    sh = sourceWidth / targetRatio;
    sy = (sourceHeight - sh) / 2;
  }
  ctx.drawImage(image, sx, sy, sw, sh, x, y, width, height);
}

export function drawFittedLines(ctx, fitted, {
  x,
  y,
  align = 'left',
  stroke = false,
  strokeStyle = '#000000',
  fillStyle = '#ffffff',
  strokeWidth = 0,
} = {}) {
  ctx.save();
  ctx.font = fitted.font;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  if (stroke) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = strokeWidth;
    ctx.strokeStyle = strokeStyle;
  }
  ctx.fillStyle = fillStyle;
  fitted.lines.forEach((line, index) => {
    if (!line) return;
    const lineY = y + index * fitted.lineHeight;
    if (stroke) ctx.strokeText(line, x, lineY);
    ctx.fillText(line, x, lineY);
  });
  ctx.restore();
}
