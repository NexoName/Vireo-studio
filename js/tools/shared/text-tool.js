import { isPlainObject } from '../../ui/dom.js';
import { createSaveStatus } from '../../ui/save-status.js';
import { copyText } from '../../utils/clipboard.js';

function cloneDraft(value) {
  try {
    if (typeof structuredClone === 'function') return structuredClone(value);
    return JSON.parse(JSON.stringify(value));
  } catch {
    return { ...value };
  }
}

/**
 * Draft + autosave session for the non-canvas starter tools.
 * The payload shape is always { state: {...} } and is versioned by the repository.
 */
export async function createDraftSession(context, { defaults, sanitize, debounceMs = 500 }) {
  const { tool, autosave, drafts, signal, notify } = context;
  let state = { ...defaults };
  let loadError = null;

  try {
    const draft = await drafts.getDraft(tool.id);
    if (draft && isPlainObject(draft.payload) && isPlainObject(draft.payload.state)) {
      state = sanitize ? sanitize(draft.payload.state, defaults) : { ...defaults, ...draft.payload.state };
    }
  } catch (error) {
    loadError = error;
  }

  let saver = null;
  let lastSaveState = 'idle';
  let lastSaveErrorAt = 0;

  const saveUi = createSaveStatus({
    signal,
    onRetry: async () => {
      if (saver) await saver.flush();
    },
  });

  saver = autosave.create({
    toolId: tool.id,
    debounceMs,
    onStatus: (event) => {
      saveUi.update(event);
      if (event.status === 'error') {
        const now = Date.now();
        if (lastSaveState !== 'error' || now - lastSaveErrorAt > 5000) {
          lastSaveErrorAt = now;
          notify({
            type: 'error',
            title: 'Draft not saved yet',
            message: event.code === 'quota'
              ? 'Local storage is full. Free some space, then press Retry save. Your work is still open in this tab.'
              : 'Local draft storage is not available. Your work stays open in this tab. Press Retry save to try again.',
          });
        }
      }
      lastSaveState = event.status;
    },
  });

  return {
    get state() { return state; },
    get loadError() { return loadError; },
    saveUi,
    update(nextState) {
      state = nextState;
      saver.schedule({ state: cloneDraft(state) });
    },
    scheduleCurrent() {
      saver.schedule({ state: cloneDraft(state) });
    },
    flush() {
      return saver.flush();
    },
    destroy() {
      saver.dispose();
    },
  };
}

export function notifyDraftLoadError(loadError, notify, fallbackMessage = 'Starting fresh. Local draft storage may be unavailable or full. New changes will try to save again.') {
  if (!loadError) return;
  notify({
    type: 'error',
    title: 'Saved draft not loaded',
    message: fallbackMessage,
  });
}

/**
 * Copy text with a manual-copy dialog fallback when the clipboard is blocked.
 */
export async function copyWithFallback(text, {
  notify,
  copyFallback,
  title = 'Copy this text',
  successMessage = 'Copied to clipboard.',
}) {
  const result = await copyText(text);
  if (result.ok) {
    notify({ type: 'success', title: successMessage });
    return true;
  }
  copyFallback(String(text ?? ''), { title });
  return false;
}
