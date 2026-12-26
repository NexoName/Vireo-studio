import { supportsFileShare } from './capabilities.js';

/** Share plain text when the browser supports Web Share. Never throws. */
export async function shareText({
  title = 'Made with Vireo Studio',
  text = '',
  navigator: navigatorLike = globalThis.navigator,
  data = null,
} = {}) {
  if (!navigatorLike || typeof navigatorLike.share !== 'function') {
    return { shared: false, reason: 'unsupported' };
  }
  try {
    const payload = data && typeof data === 'object' ? { ...data, title, text: String(text ?? '') } : { title, text: String(text ?? '') };
    await navigatorLike.share(payload);
    return { shared: true, reason: 'shared' };
  } catch (error) {
    if (error && error.name === 'AbortError') return { shared: false, reason: 'cancelled' };
    return { shared: false, reason: 'blocked' };
  }
}

/**
 * Share an image file when the runtime supports it. Never throws.
 * Results: { shared: true } or { shared: false, reason: 'unsupported'|'cancelled'|'blocked' }.
 */
export async function shareBlob(blob, {
  filename = 'vireo-export.png',
  title = 'Made with Vireo Studio',
  text = '',
  type = blob?.type || 'image/png',
  navigator: navigatorLike = globalThis.navigator,
  File: FileCtor = globalThis.File,
} = {}) {
  if (!blob || !navigatorLike || typeof navigatorLike.share !== 'function') {
    return { shared: false, reason: 'unsupported' };
  }
  if (!supportsFileShare(navigatorLike, FileCtor) || typeof FileCtor !== 'function') {
    return { shared: false, reason: 'unsupported' };
  }

  let file;
  try {
    file = new FileCtor([blob], filename, { type });
    if (typeof navigatorLike.canShare !== 'function' || navigatorLike.canShare({ files: [file] }) !== true) {
      return { shared: false, reason: 'unsupported' };
    }
  } catch {
    return { shared: false, reason: 'unsupported' };
  }

  try {
    const payload = { files: [file], title };
    if (text) payload.text = text;
    await navigatorLike.share(payload);
    return { shared: true, reason: 'shared' };
  } catch (error) {
    if (error && error.name === 'AbortError') {
      return { shared: false, reason: 'cancelled' };
    }
    return { shared: false, reason: 'blocked' };
  }
}
