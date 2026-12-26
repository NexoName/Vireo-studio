import { h } from '../../ui/dom.js';
import { icon } from '../../ui/icons.js';
import { chipGroup, selectField, studioHeader, switchControl, textField } from '../shared/controls.js';
import { copyWithFallback, createDraftSession, notifyDraftLoadError } from '../shared/text-tool.js';
import { rangeField } from '../shared/studio-kit.js';
import { shareText } from '../../utils/share.js';
import { INVISIBLE_CHARACTERS } from '../../utils/unicode.js';
import {
  BIO_STYLES,
  DEFAULT_STATE,
  MAX_BIO_TEXT,
  MAX_INVISIBLE_COUNT,
  MODES,
  SYMBOL_GROUPS,
  TOOL_ID,
  getInvisibleCharacter,
  normalizeSymbolsState,
  validateBioText,
} from './state.js';
import { bioCharacterCount, buildInvisibleOutput, formatBio } from './render.js';

let active = null;

function buildSymbols(context) {
  const { root, tool, signal, settings, notify, copyFallback, document: doc = globalThis.document } = context;
  const baseDefaults = { ...DEFAULT_STATE, credit: settings.get().creditTag === true };

  return (async () => {
    const session = await createDraftSession(context, {
      defaults: baseDefaults,
      sanitize: (raw, base) => normalizeSymbolsState(raw, base),
      debounceMs: 450,
    });
    const state = () => session.state;

    const page = h('div', { class: 'page studio-page symbols-page', dataset: { tool: tool.id } });
    page.append(studioHeader({
      tool,
      lead: 'Copy invisible characters, format a bio with clean line breaks and symbols, or pick from a vault of copy-ready glyphs.',
    }));

    // ---------- Mode switch ----------
    const modeGroup = chipGroup({
      label: 'Symbol tool',
      value: state().mode,
      options: MODES.map((mode) => ({ id: mode.id, label: mode.label })),
      signal,
      onChange: (id) => setState({ mode: id }),
    });
    const modeBar = h('div', { class: 'symbols-mode-bar', id: 'symbols-modes' }, modeGroup.element);

    // ---------- Panels ----------
    const invisiblePanel = h('div', { class: 'symbols-panel', dataset: { panel: 'invisible' } });
    const bioPanel = h('div', { class: 'symbols-panel', dataset: { panel: 'bio' } });
    const vaultPanel = h('div', { class: 'symbols-panel', dataset: { panel: 'vault' } });

    // Invisible character panel
    const invisibleOutput = h('textarea', {
      id: 'symbols-invisible-output',
      class: 'textarea input--mono symbols-invisible-output',
      rows: 3,
      attrs: { readonly: '', 'aria-label': 'Invisible character output', spellcheck: 'false' },
    });
    const invisibleMeta = h('p', { class: 'field__hint', id: 'symbols-invisible-meta' });
    const invisibleCopy = h('button', { id: 'symbols-invisible-copy', class: 'btn btn--primary', type: 'button' },
      icon('copy', { size: 18 }), 'Copy invisible text');
    const invisibleNote = h('p', { class: 'studio-footnote' },
      'Invisible characters are real Unicode characters. Some apps strip or trim them. Use them only for layout and never to mislead people.');

    const charField = selectField({
      id: 'symbols-char',
      label: 'Invisible character',
      value: state().invisibleId,
      options: INVISIBLE_CHARACTERS.map((entry) => ({ id: entry.id, label: `${entry.name} · ${entry.code}` })),
      signal,
      onChange: (value) => setState({ invisibleId: value }),
    });
    const countField = rangeField({
      id: 'symbols-count',
      label: 'How many',
      min: 1,
      max: MAX_INVISIBLE_COUNT,
      step: 1,
      value: state().invisibleCount,
      format: (value) => String(value),
      signal,
      onInput: (value) => setState({ invisibleCount: value }),
    });

    const invisiblePreviewPanel = h('section', { class: 'preview-panel', attrs: { 'aria-label': 'Invisible character output' } },
      h('div', { class: 'output-box' }, invisibleOutput),
      invisibleMeta,
      h('div', { class: 'preview-actions' }, invisibleCopy));
    const invisibleControls = h('section', { class: 'control-panel', attrs: { 'aria-label': 'Invisible character controls' } },
      h('div', { class: 'control-panel__head' },
        h('div', null,
          h('h2', { class: 'control-panel__title', text: 'Invisible character' }),
          h('p', { class: 'control-panel__hint', text: 'Pick a blank character and copy it as many times as you need.' }))),
      charField.element,
      countField.element,
      invisibleNote);
    invisiblePanel.append(h('div', { class: 'studio-layout' }, invisiblePreviewPanel, invisibleControls));

    // Bio formatter panel
    const bioInput = textField({
      id: 'symbols-bio-input',
      label: 'Your bio',
      value: state().bioText,
      placeholder: 'One line per row',
      multiline: true,
      rows: 4,
      maxLength: MAX_BIO_TEXT,
      hint: 'Each non-empty row becomes one bio line. Up to five rows are used.',
      signal,
      onInput: (value) => {
        if (state().bioText === value) return;
        setState({ bioText: value });
      },
    });
    const bioPreview = h('textarea', {
      id: 'symbols-bio-preview',
      class: 'textarea input--mono symbols-bio-preview',
      rows: 8,
      attrs: { readonly: '', 'aria-label': 'Formatted bio preview', spellcheck: 'false' },
    });
    const bioMeta = h('p', { class: 'field__hint', id: 'symbols-bio-meta' });
    const bioCopy = h('button', { id: 'symbols-bio-copy', class: 'btn btn--primary', type: 'button' },
      icon('copy', { size: 18 }), 'Copy bio');
    const bioShare = h('button', { id: 'symbols-share', class: 'btn btn--ghost', type: 'button' },
      icon('share', { size: 18 }), 'Share bio');
    const bioStyleGroup = chipGroup({
      label: 'Bio style',
      value: state().bioStyle,
      options: BIO_STYLES.map((style) => ({ id: style.id, label: style.label })),
      signal,
      onChange: (id) => setState({ bioStyle: id }),
    });
    const creditSwitch = switchControl({
      id: 'symbols-credit',
      label: 'Credit line when copying or sharing',
      description: 'Adds “Made with Vireo Studio” after the formatted bio.',
      checked: state().credit,
      signal,
      onChange: (checked) => setState({ credit: checked }),
    });

    const bioPreviewPanel = h('section', { class: 'preview-panel', attrs: { 'aria-label': 'Bio preview' } },
      h('div', { class: 'output-box' }, bioPreview),
      bioMeta,
      h('div', { class: 'preview-actions' }, bioCopy, bioShare));
    const bioControls = h('section', { class: 'control-panel', attrs: { 'aria-label': 'Bio controls' } },
      h('div', { class: 'control-panel__head' },
        h('div', null,
          h('h2', { class: 'control-panel__title', text: 'Bio formatter' }),
          h('p', { class: 'control-panel__hint', text: 'Turn plain rows into a styled bio. Original punctuation and words stay intact.' }))),
      bioInput.element,
      h('div', { class: 'field' },
        h('span', { class: 'field__label', attrs: { 'aria-hidden': 'true' }, text: 'Bio style' }),
        h('div', { id: 'symbols-bio-style' }, bioStyleGroup.element)),
      creditSwitch.element,
      h('p', { class: 'studio-footnote', text: 'Decorative symbols count toward social bio limits. Check the limit in the app where you paste the bio.' }));
    bioPanel.append(h('div', { class: 'studio-layout' }, bioPreviewPanel, bioControls));

    // Symbol vault panel
    const vaultIntro = h('div', { class: 'preview-panel symbols-vault-intro' },
      h('h2', { class: 'control-panel__title', text: 'Symbol vault' }),
      h('p', { class: 'control-panel__hint', text: 'Tap any symbol to copy it. If the clipboard is blocked, a dialog shows the symbol selected for manual copy.' }));
    const vaultGroups = SYMBOL_GROUPS.map((group) => h('section', { class: 'symbol-group', attrs: { 'aria-label': group.label } },
      h('h3', { class: 'symbol-group__title', text: group.label }),
      h('div', { class: 'symbol-grid' }, group.items.map((symbol) => h('button', {
        class: 'symbol-button',
        type: 'button',
        text: symbol,
        dataset: { symbol },
        attrs: { 'aria-label': `Copy symbol ${symbol}`, title: `Copy ${symbol}` },
      })))));
    vaultPanel.append(vaultIntro, ...vaultGroups);

    const body = h('div', { class: 'symbols-body' }, modeBar, session.saveUi.element, invisiblePanel, bioPanel, vaultPanel);
    page.append(body);

    // ---------- Logic ----------
    function syncPanels() {
      const mode = state().mode;
      invisiblePanel.hidden = mode !== 'invisible';
      bioPanel.hidden = mode !== 'bio';
      vaultPanel.hidden = mode !== 'vault';
    }

    function updateOutputs() {
      const current = state();
      const character = getInvisibleCharacter(current.invisibleId);
      const invisible = buildInvisibleOutput({ ...current, invisibleChar: character.char });
      invisibleOutput.value = invisible;
      invisibleMeta.textContent = `${current.invisibleCount} character${current.invisibleCount === 1 ? '' : 's'} · ${character.name} (${character.code}) · ${character.note}`;

      const formatted = formatBio(current.bioText, current.bioStyle, { credit: current.credit });
      bioPreview.value = formatted;
      const validation = validateBioText(current.bioText);
      if (!validation.ok) {
        bioMeta.textContent = validation.message;
      } else {
        const count = bioCharacterCount(formatted);
        bioMeta.textContent = `${count} character${count === 1 ? '' : 's'} in the formatted bio. Up to ${MAX_BIO_TEXT} characters of source text.`;
      }
    }

    function syncUi(forceText = false) {
      const current = state();
      modeGroup.setValue(current.mode);
      charField.select.value = current.invisibleId;
      countField.setValue(current.invisibleCount);
      if (forceText && bioInput.input.value !== current.bioText) bioInput.input.value = current.bioText;
      bioStyleGroup.setValue(current.bioStyle);
      creditSwitch.setChecked(current.credit);
      syncPanels();
      updateOutputs();
    }

    function setState(patch) {
      const current = state();
      const next = normalizeSymbolsState({ ...current, ...patch }, baseDefaults);
      if (JSON.stringify(next) === JSON.stringify(current)) return;
      session.update(next);
      syncUi();
    }

    async function copyValue(text, { title, successMessage, emptyMessage }) {
      if (!String(text ?? '').trim() && !text) {
        notify({ type: 'info', title: 'Nothing to copy yet', message: emptyMessage });
        return false;
      }
      return copyWithFallback(String(text), { notify, copyFallback, title, successMessage });
    }

    let invisibleBusy = false;
    invisibleCopy.addEventListener('click', async () => {
      if (invisibleBusy) return;
      invisibleBusy = true;
      try {
        const character = getInvisibleCharacter(state().invisibleId);
        await copyValue(buildInvisibleOutput({ ...state(), invisibleChar: character.char }), {
          title: 'Copy your invisible text',
          successMessage: `Copied ${state().invisibleCount} invisible character${state().invisibleCount === 1 ? '' : 's'}.`,
          emptyMessage: 'Choose a character first.',
        });
      } finally {
        invisibleBusy = false;
      }
    }, { signal });

    let bioBusy = false;
    bioCopy.addEventListener('click', async () => {
      if (bioBusy) return;
      const validation = validateBioText(state().bioText);
      if (!validation.ok) {
        notify({ type: 'info', title: 'Bio is empty', message: validation.message });
        return;
      }
      bioBusy = true;
      try {
        const text = formatBio(state().bioText, state().bioStyle, { credit: state().credit });
        await copyValue(text, {
          title: 'Copy your formatted bio',
          successMessage: 'Formatted bio copied to clipboard.',
          emptyMessage: validation.message,
        });
      } finally {
        bioBusy = false;
      }
    }, { signal });

    let shareBusy = false;
    bioShare.addEventListener('click', async () => {
      if (shareBusy) return;
      const validation = validateBioText(state().bioText);
      if (!validation.ok) {
        notify({ type: 'info', title: 'Bio is empty', message: validation.message });
        return;
      }
      const text = formatBio(state().bioText, state().bioStyle, { credit: state().credit });
      shareBusy = true;
      try {
        const result = await shareText({ title: 'My formatted bio', text });
        if (result.shared) {
          notify({ type: 'success', title: 'Share sheet opened', message: 'Pick an app to receive your bio.' });
          return;
        }
        if (result.reason === 'cancelled') return;
        // Sharing is unavailable or blocked: copy with the manual fallback.
        await copyWithFallback(text, {
          notify,
          copyFallback,
          title: 'Copy your formatted bio',
          successMessage: result.reason === 'blocked' ? 'Sharing was blocked, so the bio was copied instead.' : 'Sharing is not supported here, so the bio was copied instead.',
        });
      } finally {
        shareBusy = false;
      }
    }, { signal });

    vaultPanel.addEventListener('click', async (event) => {
      const button = event.target.closest?.('button[data-symbol]');
      if (!button) return;
      const symbol = button.dataset.symbol || button.textContent;
      await copyValue(symbol, {
        title: 'Copy this symbol',
        successMessage: `${symbol} copied to clipboard.`,
        emptyMessage: 'Choose a symbol first.',
      });
    }, { signal });

    root.replaceChildren(page);
    syncUi(true);
    notifyDraftLoadError(session.loadError, notify, 'Your saved Symbol Vault draft could not be loaded. Starting fresh.');

    const instance = {
      serialize() {
        return { state: { ...state() } };
      },
      restore(payload) {
        const raw = payload && typeof payload === 'object' && payload.state && typeof payload.state === 'object' ? payload.state : payload;
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
        const next = normalizeSymbolsState(raw, baseDefaults);
        session.update(next);
        syncUi(true);
        return true;
      },
      destroy() {
        session.destroy();
      },
    };
    return instance;
  })();
}

export default {
  id: TOOL_ID,
  async mount(context) {
    const instance = await buildSymbols(context);
    active = instance;
    return {
      destroy() {
        instance.destroy();
        if (active === instance) active = null;
      },
    };
  },
  serialize() {
    return active ? active.serialize() : null;
  },
  restore(payload) {
    return active ? active.restore(payload) : false;
  },
  destroy() {
    if (active) {
      active.destroy();
      active = null;
    }
  },
};
