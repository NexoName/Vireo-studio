import { h } from './dom.js';
import { icon } from './icons.js';

let dialogSequence = 0;

/**
 * Accessible modal dialog built on <dialog>. Resolves with the chosen action value,
 * or null when dismissed with Escape, the close button, or a backdrop click.
 * Never rejects.
 */
export function openDialog({
  title,
  description = '',
  content = null,
  actions = [],
  dismissLabel = 'Close dialog',
  initialFocus = null,
  document: doc = globalThis.document,
} = {}) {
  return new Promise((resolve) => {
    if (!doc || typeof doc.createElement !== 'function') {
      resolve(null);
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;
    const titleId = `dialog-title-${++dialogSequence}`;
    const descriptionId = description ? `dialog-description-${dialogSequence}` : '';
    const previousFocus = doc.activeElement ?? null;
    let settled = false;

    const dialog = h('dialog', {
      class: 'app-dialog',
      attrs: {
        'aria-labelledby': titleId,
        ...(descriptionId ? { 'aria-describedby': descriptionId } : {}),
      },
    });

    function finish(value) {
      if (settled) return;
      settled = true;
      controller.abort();
      try {
        if (typeof dialog.close === 'function' && dialog.open) dialog.close();
      } catch { /* dialog may already be closed */ }
      if (dialog.isConnected) dialog.remove();
      try {
        if (previousFocus && previousFocus.isConnected !== false && typeof previousFocus.focus === 'function') {
          previousFocus.focus({ preventScroll: true });
        }
      } catch { /* focus restoration is best effort */ }
      resolve(value);
    }

    const actionButtons = new Map();
    const footer = h('div', { class: 'dialog__actions' });
    for (const action of actions) {
      const button = h('button', {
        class: `btn btn--${action.variant ?? 'ghost'}`,
        type: 'button',
        text: action.label,
        autofocus: action.autofocus === true ? true : undefined,
      });
      button.addEventListener('click', () => finish(action.value ?? null), { signal });
      actionButtons.set(action.value ?? null, button);
      footer.append(button);
    }

    const header = h('div', { class: 'dialog__header' },
      h('h2', { class: 'dialog__title', id: titleId, text: title ?? '' }),
      h('button', {
        class: 'icon-button dialog__close',
        type: 'button',
        attrs: { 'aria-label': dismissLabel },
        on: { click: () => finish(null) },
      }, icon('close', { size: 18 })));

    const body = h('div', { class: 'dialog__body' },
      description ? h('p', { class: 'dialog__description', id: descriptionId, text: description }) : null,
      content);

    dialog.append(header, body);
    if (actions.length > 0) dialog.append(footer);

    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      finish(null);
    }, { signal });
    dialog.addEventListener('close', () => {
      if (!settled) finish(null);
    }, { signal });
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) finish(null);
    }, { signal });

    doc.body.append(dialog);
    let opened = false;
    try {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
        opened = true;
      }
    } catch {
      opened = false;
    }
    if (!opened) {
      dialog.setAttribute('open', '');
      dialog.setAttribute('role', 'dialog');
      dialog.setAttribute('aria-modal', 'true');
      dialog.classList.add('app-dialog--fallback');
    }

    const focusTarget = typeof initialFocus === 'function' ? initialFocus() : initialFocus;
    if (focusTarget && typeof focusTarget.focus === 'function') {
      try { focusTarget.focus({ preventScroll: true }); } catch { /* best effort */ }
    }
  });
}

export function confirmDialog({
  title = 'Are you sure?',
  description = '',
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  document: doc = globalThis.document,
} = {}) {
  return openDialog({
    document: doc,
    title,
    description,
    actions: [
      { label: cancelLabel, value: false, variant: 'ghost', autofocus: true },
      { label: confirmLabel, value: true, variant: danger ? 'danger' : 'primary' },
    ],
  }).then((value) => value === true);
}
