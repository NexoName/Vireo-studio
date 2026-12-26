import { h } from '../../ui/dom.js';

export function textField({
  id,
  label,
  value = '',
  placeholder = '',
  multiline = false,
  rows = 3,
  maxLength,
  optional = false,
  hint = '',
  onInput,
  signal,
}) {
  const input = h(multiline ? 'textarea' : 'input', {
    id,
    class: multiline ? 'textarea' : 'input',
    placeholder,
    maxLength,
    rows: multiline ? rows : undefined,
    attrs: { autocomplete: 'off', spellcheck: 'true' },
  });
  input.value = value;
  if (typeof onInput === 'function') {
    input.addEventListener('input', () => onInput(input.value), signal ? { signal } : undefined);
  }
  const element = h('div', { class: 'field' },
    h('label', { class: 'field__label', htmlFor: id },
      h('span', { text: label }),
      optional ? h('span', { class: 'field__optional', text: 'Optional' }) : null),
    input,
    hint ? h('p', { class: 'field__hint', text: hint }) : null);
  return { element, input };
}

export function selectField({
  id,
  label,
  value,
  options = [],
  onChange,
  hint = '',
  signal,
}) {
  const select = h('select', { id, class: 'select' });
  for (const option of options) {
    const optionElement = h('option', { value: option.id, text: option.label });
    if (option.id === value) optionElement.selected = true;
    select.append(optionElement);
  }
  if (typeof onChange === 'function') {
    select.addEventListener('change', () => onChange(select.value), signal ? { signal } : undefined);
  }
  const element = h('div', { class: 'field' },
    h('label', { class: 'field__label', htmlFor: id }, h('span', { text: label })),
    h('div', { class: 'select-wrap' }, select),
    hint ? h('p', { class: 'field__hint', text: hint }) : null);
  return { element, select };
}

export function switchControl({
  id,
  label,
  description = '',
  checked = false,
  disabled = false,
  onChange,
  signal,
}) {
  const input = h('input', {
    id,
    class: 'switch__input',
    type: 'checkbox',
    checked,
    disabled,
  });
  if (typeof onChange === 'function') {
    input.addEventListener('change', () => onChange(input.checked), signal ? { signal } : undefined);
  }
  const element = h('label', {
    class: `switch${disabled ? ' switch--disabled' : ''}`,
    htmlFor: id,
  },
  input,
  h('span', { class: 'switch__track', attrs: { 'aria-hidden': 'true' } }),
  h('span', { class: 'switch__body' },
    h('span', { class: 'switch__label', text: label }),
    description ? h('span', { class: 'switch__desc', text: description }) : null));

  return {
    element,
    input,
    setDisabled(nextDisabled) {
      input.disabled = nextDisabled;
      element.classList.toggle('switch--disabled', nextDisabled);
    },
    setChecked(nextChecked) {
      input.checked = nextChecked;
    },
  };
}

/**
 * A row or wrap of toggle buttons with aria-pressed state.
 * options: [{ id, label, swatches?: string[] }]
 */
export function chipGroup({
  label,
  value,
  options = [],
  onChange,
  className = 'chip-row',
  signal,
}) {
  let current = value;
  const buttons = new Map();
  const group = h('div', {
    class: className,
    attrs: { role: 'group', 'aria-label': label },
  });

  function setValue(next) {
    current = next;
    for (const [id, button] of buttons) {
      button.setAttribute('aria-pressed', String(id === next));
    }
  }

  for (const option of options) {
    const button = h('button', {
      class: 'chip',
      type: 'button',
      attrs: {
        'aria-pressed': String(option.id === current),
        'data-value': option.id,
      },
    });
    if (Array.isArray(option.swatches)) {
      const swatches = h('span', { class: 'chip__swatches', attrs: { 'aria-hidden': 'true' } });
      for (const color of option.swatches) {
        const dot = h('span', { class: 'palette-dot' });
        dot.style.background = color;
        swatches.append(dot);
      }
      button.append(swatches);
    }
    button.append(h('span', { text: option.label }));
    button.addEventListener('click', () => {
      if (option.id === current) return;
      setValue(option.id);
      if (typeof onChange === 'function') onChange(option.id);
    }, signal ? { signal } : undefined);
    buttons.set(option.id, button);
    group.append(button);
  }

  return {
    element: group,
    buttons,
    setValue,
    get value() { return current; },
  };
}

export function studioHeader({ tool, lead, badgeText = 'Studio' }) {
  return h('header', { class: 'page-head' },
    h('div', { class: 'page-head__meta' },
      h('span', { class: 'badge badge--accent' },
        h('span', { class: 'badge__dot' }),
        tool.category),
      h('span', { class: 'badge', text: badgeText })),
    h('h1', { class: 'page-title', id: `tool-title-${tool.id}`, tabindex: '-1', text: tool.name }),
    h('p', { class: 'page-lead', text: lead }));
}
