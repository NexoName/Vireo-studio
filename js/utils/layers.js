import { clamp } from './canvas.js';

/** Normalized layer coordinates are in 0..1 and stay stable across canvas sizes. */

export function normalizePoint(x, y, width, height) {
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return { x: 0, y: 0 };
  return {
    x: clamp((Number(x) || 0) / w, 0, 1),
    y: clamp((Number(y) || 0) / h, 0, 1),
  };
}

export function denormalizePoint(point, width, height) {
  return {
    x: clamp(Number(point?.x) || 0, 0, 1) * Math.max(0, Number(width) || 0),
    y: clamp(Number(point?.y) || 0, 0, 1) * Math.max(0, Number(height) || 0),
  };
}

/** Convert a pointer position inside a displayed canvas into normalized canvas coordinates. */
export function pointerToNormalized(clientX, clientY, rect, { clampToCanvas = true } = {}) {
  const width = Number(rect?.width) || 0;
  const height = Number(rect?.height) || 0;
  if (width <= 0 || height <= 0) return { x: 0, y: 0 };
  const rawX = ((Number(clientX) || 0) - (Number(rect.left) || 0)) / width;
  const rawY = ((Number(clientY) || 0) - (Number(rect.top) || 0)) / height;
  return {
    x: clampToCanvas ? clamp(rawX, 0, 1) : rawX,
    y: clampToCanvas ? clamp(rawY, 0, 1) : rawY,
  };
}

export function clampLayerPosition(position, margin = 0.02) {
  const safeMargin = clamp(Number(margin) || 0, 0, 0.45);
  return {
    ...position,
    x: clamp(Number(position?.x) || 0, safeMargin, 1 - safeMargin),
    y: clamp(Number(position?.y) || 0, safeMargin, 1 - safeMargin),
  };
}

export function moveLayerNormalized(layer, deltaX, deltaY, { margin = 0.02 } = {}) {
  return clampLayerPosition({
    ...layer,
    x: (Number(layer?.x) || 0) + (Number(deltaX) || 0),
    y: (Number(layer?.y) || 0) + (Number(deltaY) || 0),
  }, margin);
}

export function nudgeLayerNormalized(layer, key, step = 0.02, { margin = 0.02 } = {}) {
  const amount = Math.max(0.001, Number(step) || 0.02);
  switch (key) {
    case 'ArrowLeft': return moveLayerNormalized(layer, -amount, 0, { margin });
    case 'ArrowRight': return moveLayerNormalized(layer, amount, 0, { margin });
    case 'ArrowUp': return moveLayerNormalized(layer, 0, -amount, { margin });
    case 'ArrowDown': return moveLayerNormalized(layer, 0, amount, { margin });
    default: return layer;
  }
}

export function rectsOverlap(a, b, pad = 0) {
  return !(
    a.right + pad <= b.left
    || b.right + pad <= a.left
    || a.bottom + pad <= b.top
    || b.bottom + pad <= a.top
  );
}

/** Point-in-rect test for normalized layer bounds. */
export function pointInRect(px, py, rect) {
  return px >= rect.left && px <= rect.right && py >= rect.top && py <= rect.bottom;
}

export function boundsToRect(bounds) {
  return {
    left: bounds.cx - bounds.width / 2,
    right: bounds.cx + bounds.width / 2,
    top: bounds.cy - bounds.height / 2,
    bottom: bounds.cy + bounds.height / 2,
  };
}
