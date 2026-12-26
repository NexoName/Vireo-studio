import { h } from './dom.js';
import { openDialog } from './dialog.js';

/**
 * When clipboard access is blocked, show the text in a selectable field so the
 * user can still copy it with the keyboard or context menu.
 */
export function showManualCopyDialog(text, {
  title = 'Copy this text',
  description = 'Clipboard access is blocked in this browser. The text is selected below. Copy it with your keyboard or the context menu.',
  document: doc = globalThis.document,
} = {}) {
  const value = String(text ?? '');
  const field = h('textarea', {
    class: 'input input--mono copy-fallback',
    attrs: { readonly: '', rows: 7, spellcheck: 'false', 'aria-label': 'Text to copy' },
  });
  field.value = value;

  void openDialog({
    document: doc,
    title,
    description,
    content: h('div', { class: 'dialog__field' }, field),
    actions: [{ label: 'Done', value: 'done', variant: 'primary' }],
    initialFocus: () => {
      field.focus({ preventScroll: true });
      field.select();
      return field;
    },
  });
}
