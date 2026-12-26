import { h } from './dom.js';
import { icon } from './icons.js';

/**
 * A view-level error boundary panel. Focus lands on the heading so keyboard and
 * screen-reader users learn immediately that the view failed.
 */
export function createErrorPanel({
  title = 'This view could not open',
  message = 'Something went wrong while loading this screen. Your saved drafts are still on this device.',
  onRetry = null,
  document: doc = globalThis.document,
} = {}) {
  const actions = h('div', { class: 'error-panel__actions' });
  if (typeof onRetry === 'function') {
    actions.append(h('button', {
      class: 'btn btn--primary',
      type: 'button',
      on: { click: onRetry },
    }, icon('refresh', { size: 18 }), 'Try again'));
  }
  actions.append(h('a', {
    class: 'btn btn--ghost',
    href: '/',
    dataset: { route: '' },
  }, 'Go to home'));

  return h('section', { class: 'error-panel', attrs: { role: 'alert' } },
    h('span', { class: 'error-panel__icon' }, icon('alert', { size: 28 })),
    h('p', { class: 'eyebrow', text: 'Error boundary' }),
    h('h1', { class: 'error-panel__title', tabindex: '-1', text: title }),
    h('p', { class: 'error-panel__message', text: message }),
    actions);
}

/**
 * Last-resort handling for errors outside a guarded view. Prevents unhandled
 * rejections from producing console noise and tells the user what happened.
 */
export function installGlobalErrorHandlers({
  window: win = globalThis.window,
  document: doc = globalThis.document,
  notify,
  onError,
} = {}) {
  if (!win || typeof win.addEventListener !== 'function') return () => {};
  const controller = new AbortController();
  const { signal } = controller;
  let lastReportedAt = 0;

  const report = (error, kind) => {
    try { onError?.(error, kind); } catch { /* diagnostics must not throw */ }
    const now = Date.now();
    if (now - lastReportedAt < 1500) return;
    lastReportedAt = now;
    if (typeof notify === 'function') {
      notify({
        type: 'error',
        title: 'Something went wrong',
        message: 'The action did not finish. Your saved drafts are still on this device.',
      });
    }
  };

  win.addEventListener('unhandledrejection', (event) => {
    event.preventDefault();
    report(event.reason, 'unhandledrejection');
  }, { signal });

  win.addEventListener('error', (event) => {
    const error = event.error instanceof Error ? event.error : (event.message ? new Error(event.message) : null);
    if (!error) return;
    event.preventDefault();
    report(error, 'error');
  }, { signal });

  return () => controller.abort();
}

export function reportErrorToUser(error, { notify, fallbackMessage = 'The action did not finish. Please try again.' } = {}) {
  if (!error) return;
  if (error.name === 'AbortError') return;
  if (typeof notify === 'function') {
    notify({ type: 'error', title: 'That did not work', message: fallbackMessage });
  }
}
