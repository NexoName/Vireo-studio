import { supportsFileShare, supportsClipboardWrite } from './capabilities.js';

export class ExportError extends Error {
  constructor(message, code = 'export-failed') {
    super(message);
    this.name = 'ExportError';
    this.code = code;
  }
}

function slug(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'vireo';
}

export function exportFilename(toolId, variantId = 'export', extension = 'png', now = new Date()) {
  const stamp = now.toISOString().replace(/\.\d+Z$/, 'Z').replace(/[:T]/g, '-').replace('Z', '');
  return `${slug(toolId)}-${slug(variantId)}-${stamp}.${slug(extension)}`;
}

/**
 * Synchronous capability snapshot for export controls. File sharing is probed
 * with a real File object because navigator.share alone does not imply file support.
 */
export function detectExportCapabilities({
  navigator: navigatorLike = globalThis.navigator,
  document: doc = globalThis.document,
  urlApi = globalThis.URL,
  File: FileCtor,
} = {}) {
  const hasDocument = Boolean(doc && typeof doc.createElement === 'function');
  return {
    canDownload: hasDocument && Boolean(urlApi && typeof urlApi.createObjectURL === 'function'),
    canCanvasExport: hasDocument && Boolean(doc.createElement('canvas')?.getContext),
    canShare: typeof navigatorLike?.share === 'function',
    canShareFiles: supportsFileShare(navigatorLike, FileCtor),
    canCopyText: supportsClipboardWrite(navigatorLike),
  };
}

export function canvasToBlob(canvas, { type = 'image/png', quality } = {}) {
  return new Promise((resolve, reject) => {
    if (!canvas || typeof canvas.toBlob !== 'function') {
      reject(new ExportError('This browser cannot encode images for export.', 'unsupported'));
      return;
    }
    try {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new ExportError('The browser could not encode this image.', 'encode-failed'));
      }, type, quality);
    } catch (error) {
      reject(new ExportError('The browser could not encode this image.', 'encode-failed'));
    }
  });
}

/** Wrap a Blob in a File when the runtime supports it. Never throws. */
export function createFileFromBlob(blob, filename, type = blob?.type || 'application/octet-stream', FileCtor = globalThis.File) {
  try {
    if (!blob || typeof FileCtor !== 'function') return null;
    return new FileCtor([blob], filename, { type });
  } catch {
    return null;
  }
}

/** Pure export fallback selection, shared by canvas and video tools. */
export function selectExportMethod({ canShareFiles = false, canDownload = false, canOpenManual = false, preferShare = false } = {}) {
  if (preferShare && canShareFiles) return 'share';
  if (canDownload) return 'download';
  if (canShareFiles) return 'share';
  if (canOpenManual) return 'manual';
  return 'unavailable';
}

/**
 * Open a Blob URL in a new tab so the user can save it by hand when downloads
 * are blocked. The URL is revoked after a short delay, or at once if a popup is blocked.
 */
export function openBlobForManualSave(blob, {
  window: win = globalThis.window,
  urlApi = globalThis.URL,
  schedule = (fn, ms) => globalThis.setTimeout(fn, ms),
  delayMs = 60_000,
} = {}) {
  let objectUrl = null;
  try {
    if (!blob || !win || typeof win.open !== 'function' || !urlApi || typeof urlApi.createObjectURL !== 'function') {
      return { ok: false, reason: 'manual-unavailable' };
    }
    objectUrl = urlApi.createObjectURL(blob);
    const opened = win.open(objectUrl, '_blank', 'noopener');
    if (!opened) {
      try { urlApi.revokeObjectURL(objectUrl); } catch { /* already revoked */ }
      return { ok: false, reason: 'popup-blocked' };
    }
    const urlToRevoke = objectUrl;
    objectUrl = null;
    schedule(() => {
      try { urlApi.revokeObjectURL(urlToRevoke); } catch { /* already revoked */ }
    }, Math.max(1000, Number(delayMs) || 60_000));
    return { ok: true, reason: 'opened' };
  } catch {
    if (objectUrl) {
      try { urlApi.revokeObjectURL(objectUrl); } catch { /* ignore */ }
    }
    return { ok: false, reason: 'manual-failed' };
  }
}

/** Choose a real recording MIME from what MediaRecorder supports. Never guesses a container. */
export const VIDEO_RECORDING_CANDIDATES = Object.freeze([
  { mime: 'video/mp4;codecs=avc1.42E01E', extension: 'mp4' },
  { mime: 'video/mp4', extension: 'mp4' },
  { mime: 'video/webm;codecs=vp9', extension: 'webm' },
  { mime: 'video/webm;codecs=vp8', extension: 'webm' },
  { mime: 'video/webm', extension: 'webm' },
]);

export function extensionForMime(mime, fallback = 'bin') {
  const base = String(mime ?? '').split(';')[0].trim().toLowerCase();
  if (base === 'video/mp4') return 'mp4';
  if (base === 'video/webm') return 'webm';
  if (base === 'image/png') return 'png';
  if (base === 'image/jpeg') return 'jpg';
  if (base === 'image/webp') return 'webp';
  if (base === 'image/gif') return 'gif';
  const slash = base.indexOf('/');
  const tail = slash >= 0 ? base.slice(slash + 1).replace(/[^a-z0-9]+/g, '') : '';
  return tail || fallback;
}

export function negotiateVideoMime({
  isTypeSupported,
  candidates = VIDEO_RECORDING_CANDIDATES,
} = {}) {
  if (typeof isTypeSupported !== 'function') return null;
  for (const candidate of candidates) {
    try {
      if (isTypeSupported(candidate.mime) === true) {
        return { ...candidate, extension: candidate.extension || extensionForMime(candidate.mime) };
      }
    } catch {
      // Try the next candidate.
    }
  }
  return null;
}

export async function exportCanvas(canvas, { filename = exportFilename('vireo'), type = 'image/png', quality } = {}) {
  const blob = await canvasToBlob(canvas, { type, quality });
  return { blob, filename, type, size: blob.size };
}

export function downloadBlob(blob, filename, {
  document: doc = globalThis.document,
  urlApi = globalThis.URL,
  schedule = (fn, ms) => globalThis.setTimeout(fn, ms),
} = {}) {
  let objectUrl = null;
  let anchor = null;
  try {
    if (!doc || typeof doc.createElement !== 'function' || typeof doc.body?.append !== 'function') {
      return { ok: false, reason: 'download-unavailable' };
    }
    if (!urlApi || typeof urlApi.createObjectURL !== 'function' || typeof urlApi.revokeObjectURL !== 'function') {
      return { ok: false, reason: 'download-unavailable' };
    }
    objectUrl = urlApi.createObjectURL(blob);
    anchor = doc.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.rel = 'noopener';
    anchor.style.display = 'none';
    doc.body.append(anchor);
    anchor.click();
    anchor.remove();
    anchor = null;
    const urlToRevoke = objectUrl;
    objectUrl = null;
    schedule(() => {
      try { urlApi.revokeObjectURL(urlToRevoke); } catch { /* already revoked */ }
    }, 1000);
    return { ok: true, reason: 'downloaded' };
  } catch (error) {
    if (anchor) anchor.remove();
    if (objectUrl) {
      try { urlApi.revokeObjectURL(objectUrl); } catch { /* ignore */ }
    }
    return { ok: false, reason: 'download-failed' };
  }
}
