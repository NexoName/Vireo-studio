import { h } from '../../ui/dom.js';
import { icon } from '../../ui/icons.js';
import { computePreviewSize, get2dContext, getDevicePixelRatio, resetContext } from '../../utils/canvas.js';
import { downloadBlob, openBlobForManualSave } from '../../utils/export.js';
import { shareBlob } from '../../utils/share.js';

/** Shared building blocks for the production studios. */

export function createCanvasFrame({ maxWidth = 560, ariaLabel = 'Live preview', label = '' } = {}) {
  const fit = h('div', { class: 'canvas-fit' });
  fit.style.maxWidth = `${maxWidth}px`;
  const canvas = h('canvas', {
    class: 'preview-canvas',
    attrs: { role: 'img', 'aria-label': ariaLabel, ...(label ? { 'aria-description': label } : {}) },
  });
  fit.append(canvas);
  const stage = h('div', { class: 'canvas-stage' }, fit);
  return { stage, fit, canvas, setMaxWidth(width) { fit.style.maxWidth = `${width}px`; } };
}

/**
 * Paint a reduced-resolution preview canvas with bounded DPR and correct logical
 * coordinates. The render callback draws in logical canvas units.
 */
export function paintPreview({ frame, logicalWidth, logicalHeight, win = globalThis.window, lowPerformance = false, render }) {
  if (!frame?.canvas || !frame?.fit) throw new Error('A preview canvas frame is required.');
  const size = computePreviewSize({
    logicalWidth,
    logicalHeight,
    containerWidth: frame.fit.clientWidth || Math.max(160, frame.stage?.clientWidth || 320) - 24,
    devicePixelRatio: getDevicePixelRatio(win),
    lowPerformance,
  });
  if (frame.canvas.width !== size.width) frame.canvas.width = size.width;
  if (frame.canvas.height !== size.height) frame.canvas.height = size.height;
  const ctx = get2dContext(frame.canvas);
  resetContext(ctx);
  ctx.setTransform(size.scaleX, 0, 0, size.scaleY, 0, 0);
  ctx.clearRect(0, 0, logicalWidth, logicalHeight);
  render(ctx, logicalWidth, logicalHeight, size);
  return { ctx, size };
}

export function createPreviewActions({
  onDownload,
  onShare,
  onReset,
  downloadLabel = 'Download PNG',
  shareLabel = 'Share image',
  resetLabel = 'Reset studio',
}) {
  const button = (label, iconName, className, handler) => {
    const element = h('button', { class: `btn ${className}`, type: 'button' }, icon(iconName, { size: 18 }), label);
    if (handler) element.addEventListener('click', handler);
    return element;
  };
  const downloadBtn = button(downloadLabel, 'download', 'btn--primary', onDownload);
  const shareBtn = button(shareLabel, 'share', 'btn--ghost', onShare);
  const resetBtn = button(resetLabel, 'refresh', 'btn--quiet', onReset);
  const element = h('div', { class: 'preview-actions' }, downloadBtn, shareBtn, resetBtn);
  return { element, downloadBtn, shareBtn, resetBtn };
}

export function createExportStatus() {
  const element = h('p', {
    class: 'export-status',
    dataset: { state: 'idle' },
    attrs: { role: 'status', 'aria-live': 'polite' },
  });
  return {
    element,
    set(state, text) {
      element.dataset.state = state || 'idle';
      element.textContent = text || '';
    },
  };
}

export function rangeField({
  id,
  label,
  min = 0,
  max = 100,
  step = 1,
  value = 0,
  hint = '',
  format = (current) => String(current),
  signal,
  onInput,
  onChange,
}) {
  const input = h('input', {
    id,
    class: 'range',
    type: 'range',
    min,
    max,
    step,
    value,
  });
  const output = h('output', { class: 'range__value', htmlFor: id, text: format(Number(value)) });
  if (typeof onInput === 'function') {
    input.addEventListener('input', () => {
      output.textContent = format(Number(input.value));
      onInput(Number(input.value));
    }, signal ? { signal } : undefined);
  }
  if (typeof onChange === 'function') {
    input.addEventListener('change', () => onChange(Number(input.value)), signal ? { signal } : undefined);
  }
  const element = h('div', { class: 'field' },
    h('div', { class: 'field__label-row' },
      h('label', { class: 'field__label', htmlFor: id, text: label }),
      output),
    input,
    hint ? h('p', { class: 'field__hint', text: hint }) : null);
  return {
    element,
    input,
    output,
    setValue(next) {
      input.value = String(next);
      output.textContent = format(Number(next));
    },
  };
}

export function createProgressStatus() {
  return createExportStatus();
}

function fileNameForTool(toolId, variant) {
  return `${toolId}-${variant}`;
}

/** Start a download, falling back to a manual new-tab save when downloads are blocked. */
export async function deliverImageDownload({ blob, filename, notify, status }) {
  status?.set('working', 'Preparing download…');
  const result = downloadBlob(blob, filename);
  if (result.ok) {
    status?.set('done', 'Download started.');
    return { ok: true, method: 'download' };
  }
  const manual = openBlobForManualSave(blob);
  if (manual.ok) {
    status?.set('done', 'Opened in a new tab. Save the file from there.');
    notify?.({
      type: 'info',
      title: 'Save the file by hand',
      message: 'This browser blocked the direct download. The image opened in a new tab so you can save it.',
    });
    return { ok: true, method: 'manual' };
  }
  status?.set('error', 'Download failed.');
  notify?.({
    type: 'error',
    title: 'Download not available',
    message: 'This browser could not start the download. Try Share image, or open the studio in another browser.',
  });
  return { ok: false, method: 'none' };
}

/** Share a file when supported, otherwise download it or open it for manual saving. */
export async function deliverImageShare({ blob, filename, title, text, notify, status }) {
  status?.set('working', 'Preparing share…');
  const result = await shareBlob(blob, { filename, title, text });
  if (result.shared) {
    status?.set('done', 'Share sheet opened.');
    return { ok: true, method: 'share' };
  }
  if (result.reason === 'cancelled') {
    status?.set('idle', 'Sharing cancelled.');
    return { ok: false, method: 'cancelled' };
  }
  if (result.reason === 'blocked') {
    notify?.({
      type: 'error',
      title: 'Sharing was blocked',
      message: 'The browser did not allow the share sheet. The file will be saved for you instead.',
    });
  } else {
    notify?.({
      type: 'info',
      title: 'File sharing is not supported here',
      message: 'The file will be saved instead, so you can share it yourself.',
    });
  }
  const fallback = await deliverImageDownload({ blob, filename, notify, status });
  return { ok: fallback.ok, method: fallback.method === 'download' ? 'download-fallback' : fallback.method };
}

export { fileNameForTool };
