import { h } from './dom.js';
import { icon } from './icons.js';

const MAX_TOASTS = 4;
const dismissers = new WeakMap();

function stackFor(type) {
  const doc = globalThis.document;
  const polite = doc?.getElementById('toast-polite');
  const assertive = doc?.getElementById('toast-assertive');
  if (type === 'error') return assertive ?? polite;
  return polite ?? assertive;
}

function defaultDuration(type) {
  if (type === 'error') return 8000;
  if (type === 'success') return 3800;
  return 5000;
}

/**
 * Accessible toast notification. Errors go to the assertive live region.
 * Set duration: 0 for a persistent notification. The action may be async;
 * return false from onClick to keep the toast open.
 */
export function showToast({
  title = '',
  message = '',
  type = 'info',
  duration,
  action = null,
  dismissLabel = 'Dismiss notification',
} = {}) {
  const stack = stackFor(type);
  if (!stack || !globalThis.document) return { dismiss() {}, element: null };

  while (stack.children.length >= MAX_TOASTS) {
    const oldest = stack.firstElementChild;
    const dismissOldest = dismissers.get(oldest);
    if (dismissOldest) dismissOldest();
    else oldest.remove();
  }

  const controller = new AbortController();
  const effectiveDuration = duration === undefined ? defaultDuration(type) : Number(duration);
  let timer = null;
  let remaining = effectiveDuration;
  let startedAt = 0;
  let closed = false;

  const iconName = type === 'error' ? 'alert' : type === 'success' ? 'check' : 'info';
  const toast = h('div', {
    class: `toast toast--${type}`,
    dataset: { toastType: type },
  },
  h('span', { class: 'toast__icon' }, icon(iconName, { size: 18 })),
  h('div', { class: 'toast__content' },
    title ? h('p', { class: 'toast__title', text: title }) : null,
    message ? h('p', { class: 'toast__message', text: message }) : null,
    action ? h('div', { class: 'toast__actions' }) : null,
  ),
  h('button', {
    class: 'toast__close icon-button',
    type: 'button',
    attrs: { 'aria-label': dismissLabel },
    on: { click: () => dismiss() },
  }, icon('close', { size: 16 })));

  function dismiss() {
    if (closed) return;
    closed = true;
    if (timer !== null) globalThis.clearTimeout(timer);
    controller.abort();
    toast.remove();
    dismissers.delete(toast);
  }

  function arm() {
    if (closed || !Number.isFinite(remaining) || remaining <= 0) return;
    startedAt = Date.now();
    timer = globalThis.setTimeout(dismiss, Math.max(0, remaining));
  }

  function pause() {
    if (closed || timer === null) return;
    globalThis.clearTimeout(timer);
    timer = null;
    remaining = Math.max(0, remaining - (Date.now() - startedAt));
  }

  function resume() {
    if (closed || timer !== null) return;
    arm();
  }

  toast.addEventListener('pointerenter', pause, { signal: controller.signal });
  toast.addEventListener('pointerleave', resume, { signal: controller.signal });
  toast.addEventListener('focusin', pause, { signal: controller.signal });
  toast.addEventListener('focusout', (event) => {
    if (!toast.contains(event.relatedTarget)) resume();
  }, { signal: controller.signal });

  if (action && action.label) {
    const actionButton = h('button', {
      class: 'toast__action btn btn--small btn--primary',
      type: 'button',
      text: action.label,
    });
    actionButton.addEventListener('click', async () => {
      actionButton.disabled = true;
      try {
        const result = typeof action.onClick === 'function' ? await action.onClick() : undefined;
        if (result !== false) dismiss();
        else actionButton.disabled = false;
      } catch {
        dismiss();
        showToast({
          type: 'error',
          title: 'That action did not finish',
          message: 'Please try again.',
        });
      }
    }, { signal: controller.signal });
    const actionWrap = toast.querySelector('.toast__actions');
    actionWrap?.append(actionButton);
  }

  dismissers.set(toast, dismiss);
  stack.append(toast);
  arm();

  return { dismiss, element: toast };
}

export function dismissAllToasts() {
  for (const id of ['toast-polite', 'toast-assertive']) {
    const stack = globalThis.document?.getElementById(id);
    if (!stack) continue;
    for (const child of [...stack.children]) {
      const dismiss = dismissers.get(child);
      if (dismiss) dismiss();
      else child.remove();
    }
  }
}
