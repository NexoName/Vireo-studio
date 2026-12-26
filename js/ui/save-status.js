import { h } from './dom.js';

const STATUS_TEXT = Object.freeze({
  idle: 'Saves automatically',
  pending: 'Changes waiting to save…',
  saving: 'Saving…',
  saved: 'Saved on this device',
  error: 'Not saved. Local storage may be full.',
});

/**
 * Autosave status line with a retry control. Used by every starter tool so the
 * save state is always visible and quota failures are recoverable.
 */
export function createSaveStatus({ onRetry, signal } = {}) {
  const dot = h('span', { class: 'save-status__dot' });
  const text = h('span', { class: 'save-status__text', text: STATUS_TEXT.idle });
  const status = h('p', {
    class: 'save-status',
    dataset: { state: 'idle', saveStatus: '' },
    attrs: { role: 'status', 'aria-live': 'polite' },
  }, dot, text);

  const retry = h('button', {
    class: 'btn btn--ghost btn--small save-status__retry',
    type: 'button',
    text: 'Retry save',
    hidden: true,
  });

  function update({ status: state = 'idle', error = null } = {}) {
    const value = Object.hasOwn(STATUS_TEXT, state) ? state : 'idle';
    status.dataset.state = value;
    text.textContent = value === 'error' && error?.code === 'quota'
      ? 'Not saved. Local storage is full.'
      : STATUS_TEXT[value];
    retry.hidden = value !== 'error';
  }

  retry.addEventListener('click', async () => {
    if (typeof onRetry !== 'function') return;
    retry.disabled = true;
    try {
      await onRetry();
    } catch {
      update({ status: 'error' });
    } finally {
      retry.disabled = false;
    }
  }, signal ? { signal } : undefined);

  const element = h('div', { class: 'save-status-row' }, status, retry);
  return { element, status, retry, update };
}
