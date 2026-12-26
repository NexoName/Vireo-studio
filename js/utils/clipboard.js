/**
 * Copy text without assuming the async Clipboard API is allowed.
 * Tries navigator.clipboard.writeText, then a focused textarea + execCommand fallback.
 * Never throws.
 */
export async function copyText(text, {
  navigator: navigatorLike = globalThis.navigator,
  document: doc = globalThis.document,
  execCommand,
} = {}) {
  const value = String(text ?? '');
  let clipboardError = null;

  if (typeof navigatorLike?.clipboard?.writeText === 'function') {
    try {
      await navigatorLike.clipboard.writeText(value);
      return { ok: true, method: 'clipboard' };
    } catch (error) {
      clipboardError = error;
    }
  }

  let area = null;
  let previous = null;
  try {
    if (!doc || typeof doc.createElement !== 'function' || typeof doc.body?.append !== 'function') {
      return { ok: false, reason: 'unavailable', error: clipboardError };
    }
    previous = doc.activeElement ?? null;
    area = doc.createElement('textarea');
    area.value = value;
    area.setAttribute('readonly', '');
    area.setAttribute('aria-hidden', 'true');
    area.tabIndex = -1;
    area.style.position = 'fixed';
    area.style.top = '0';
    area.style.left = '0';
    area.style.width = '1px';
    area.style.height = '1px';
    area.style.opacity = '0';
    area.style.pointerEvents = 'none';
    doc.body.append(area);
    area.focus({ preventScroll: true });
    area.select();
    if (typeof area.setSelectionRange === 'function') area.setSelectionRange(0, value.length);
    const run = execCommand ?? (typeof doc.execCommand === 'function' ? doc.execCommand.bind(doc) : null);
    const copied = typeof run === 'function' ? Boolean(run('copy')) : false;
    area.remove();
    area = null;
    if (previous && typeof previous.focus === 'function' && previous.isConnected !== false) {
      try { previous.focus({ preventScroll: true }); } catch { /* focus is best effort */ }
    }
    if (copied) return { ok: true, method: 'fallback' };
    return { ok: false, reason: 'blocked', error: clipboardError };
  } catch (error) {
    if (area) area.remove();
    return { ok: false, reason: 'blocked', error: clipboardError ?? error };
  }
}
