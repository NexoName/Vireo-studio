import { h } from '../../ui/dom.js';
import { icon } from '../../ui/icons.js';
import { chipGroup, studioHeader, switchControl, textField } from '../shared/controls.js';
import { copyWithFallback, createDraftSession, notifyDraftLoadError } from '../shared/text-tool.js';
import {
  createCanvasFrame,
  createExportStatus,
  createPreviewActions,
  deliverImageDownload,
  deliverImageShare,
  paintPreview,
} from '../shared/studio-kit.js';
import { releaseCanvas } from '../../utils/canvas.js';
import { canvasToBlob, exportFilename } from '../../utils/export.js';
import {
  AURA_FORMATS,
  AURA_THEMES,
  AURA_VIBES,
  DEFAULT_STATE,
  MAX_INTENTION,
  MAX_SEED_OFFSET,
  MAX_SUBJECT,
  TOOL_ID,
  auraSeedString,
  buildAuraReadingText,
  generateAura,
  normalizeAuraState,
  validateAuraState,
} from './state.js';
import { auraDimensions, renderAura } from './render.js';

let active = null;

function buildAura(context) {
  const { root, tool, signal, settings, notify, copyFallback, document: doc = globalThis.document, window: win = globalThis.window } = context;
  const baseDefaults = { ...DEFAULT_STATE, credit: settings.get().creditTag === true };
  const lifecycle = new AbortController();

  return (async () => {
    const session = await createDraftSession(context, {
      defaults: baseDefaults,
      sanitize: (raw, base) => normalizeAuraState(raw, base),
      debounceMs: 450,
    });
    const state = () => session.state;
    const currentAura = () => generateAura(state());
    const currentDims = () => auraDimensions(state().format);

    const page = h('div', { class: 'page studio-page aura-page', dataset: { tool: tool.id } });
    page.append(studioHeader({ tool, lead: 'Type a name, pick a vibe and get a deterministic aura reading. Export it as a thermal receipt or a glowing aura card.' }));

    const layout = h('div', { class: 'studio-layout' });
    const initialDims = currentDims();
    const frame = createCanvasFrame({ maxWidth: initialDims.fitWidth, ariaLabel: 'Aura reading preview' });
    const meta = h('div', { class: 'canvas-meta' },
      h('span', { id: 'aura-meta' }),
      h('span', { text: 'PNG export' }));
    const summary = h('p', { class: 'aura-summary', id: 'aura-summary' });

    const exportStatus = createExportStatus();
    let exportBusy = false;

    async function createBlob() {
      const dims = currentDims();
      const canvas = doc.createElement('canvas');
      canvas.width = dims.width;
      canvas.height = dims.height;
      try {
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas is not available in this browser.');
        renderAura(ctx, dims.width, dims.height, state(), currentAura());
        return await canvasToBlob(canvas, { type: 'image/png' });
      } finally {
        releaseCanvas(canvas);
      }
    }

    const actions = createPreviewActions({
      onDownload: async () => {
        if (exportBusy) return;
        exportBusy = true;
        try {
          exportStatus.set('working', 'Rendering aura…');
          const blob = await createBlob();
          await deliverImageDownload({
            blob,
            filename: exportFilename(TOOL_ID, state().format, 'png'),
            notify,
            status: exportStatus,
          });
        } catch (error) {
          exportStatus.set('error', 'Export failed.');
          notify({ type: 'error', title: 'Export failed', message: error?.message || 'The aura image could not be created.' });
        } finally {
          exportBusy = false;
        }
      },
      onShare: async () => {
        if (exportBusy) return;
        exportBusy = true;
        try {
          exportStatus.set('working', 'Rendering aura…');
          const blob = await createBlob();
          await deliverImageShare({
            blob,
            filename: exportFilename(TOOL_ID, state().format, 'png'),
            title: `Aura reading for ${currentAura().subject}`,
            text: buildAuraReadingText(state(), currentAura()),
            notify,
            status: exportStatus,
          });
        } catch (error) {
          exportStatus.set('error', 'Share failed.');
          notify({ type: 'error', title: 'Share failed', message: error?.message || 'The aura image could not be created for sharing.' });
        } finally {
          exportBusy = false;
        }
      },
      onReset: async () => {
        const confirmed = await context.confirm({
          title: 'Reset Aura Studio?',
          description: 'This clears your name, intention, vibe, theme and re-roll count. Your current aura reading will be replaced.',
          confirmLabel: 'Reset studio',
          cancelLabel: 'Keep my aura',
          danger: true,
        });
        if (!confirmed || signal.aborted) return;
        const fresh = normalizeAuraState({}, baseDefaults);
        session.update(fresh);
        syncUi(true);
        scheduleDraw();
      },
    });

    const copyBtn = h('button', { id: 'aura-copy', class: 'btn btn--primary', type: 'button' },
      icon('copy', { size: 18 }), 'Copy reading');
    actions.element.prepend(copyBtn);

    const previewPanel = h('section', { class: 'preview-panel', attrs: { 'aria-label': 'Aura preview' } },
      frame.stage, meta, summary, actions.element, exportStatus.element);

    const controls = h('section', { class: 'control-panel', attrs: { 'aria-label': 'Aura controls' } });
    controls.append(h('div', { class: 'control-panel__head' },
      h('div', null,
        h('h2', { class: 'control-panel__title', text: 'Aura controls' }),
        h('p', { class: 'control-panel__hint', text: 'The same name, vibe and intention always make the same reading. Re-roll for a new one.' }))));
    controls.append(session.saveUi.element);

    const subjectField = textField({
      id: 'aura-subject',
      label: 'Name on the reading',
      value: state().subject,
      placeholder: 'Your name or handle',
      maxLength: MAX_SUBJECT,
      signal,
      onInput: (value) => {
        if (state().subject === value) return;
        setState({ subject: value });
      },
    });
    controls.append(subjectField.element);

    const intentionField = textField({
      id: 'aura-intention',
      label: 'Current intention',
      value: state().intention,
      placeholder: 'What are you making room for?',
      maxLength: MAX_INTENTION,
      optional: true,
      signal,
      onInput: (value) => {
        if (state().intention === value) return;
        setState({ intention: value });
      },
    });
    controls.append(intentionField.element);

    const vibeGroup = chipGroup({
      label: 'Vibe',
      value: state().vibe,
      options: AURA_VIBES.map((vibe) => ({ id: vibe.id, label: vibe.label })),
      signal,
      onChange: (id) => setState({ vibe: id }),
    });
    controls.append(h('div', { class: 'field' },
      h('span', { class: 'field__label', attrs: { 'aria-hidden': 'true' }, text: 'Vibe' }),
      h('div', { id: 'aura-vibes' }, vibeGroup.element)));

    const formatGroup = chipGroup({
      label: 'Output format',
      value: state().format,
      options: AURA_FORMATS.map((format) => ({ id: format.id, label: format.label })),
      signal,
      onChange: (id) => {
        setState({ format: id });
        frame.setMaxWidth(currentDims().fitWidth);
        scheduleDraw();
      },
    });
    controls.append(h('div', { class: 'field' },
      h('span', { class: 'field__label', attrs: { 'aria-hidden': 'true' }, text: 'Output format' }),
      h('div', { id: 'aura-formats' }, formatGroup.element)));

    const themeGroup = chipGroup({
      label: 'Receipt paper',
      value: state().theme,
      options: AURA_THEMES.map((theme) => ({ id: theme.id, label: theme.label })),
      signal,
      onChange: (id) => setState({ theme: id }),
    });
    const themeField = h('div', { class: 'field', id: 'aura-theme-field' },
      h('span', { class: 'field__label', attrs: { 'aria-hidden': 'true' }, text: 'Receipt paper' }),
      themeGroup.element);
    controls.append(themeField);

    const rerollBtn = h('button', { id: 'aura-reroll', class: 'btn btn--ghost btn--small', type: 'button' },
      icon('refresh', { size: 16 }), 'Re-roll aura');
    const rerollRow = h('div', { class: 'aura-reroll-row' },
      rerollBtn,
      h('p', { class: 'field__hint', id: 'aura-seed-note' }));
    controls.append(rerollRow);

    const creditSwitch = switchControl({
      id: 'aura-credit',
      label: 'Credit tag on export',
      description: 'Adds a small “Made with Vireo Studio” tag to the card or receipt.',
      checked: state().credit,
      signal,
      onChange: (checked) => setState({ credit: checked }),
    });
    controls.append(creditSwitch.element);
    controls.append(h('p', { class: 'studio-footnote', text: 'Aura readings are for fun. Nothing here predicts the future or replaces a real decision.' }));

    layout.append(previewPanel, controls);
    page.append(layout);

    let drawFrame = null;
    let drawFailed = false;

    function syncSummary() {
      const current = state();
      const aura = currentAura();
      const dims = auraDimensions(current.format);
      meta.querySelector('#aura-meta').textContent = `${current.format === 'card' ? 'Aura Card' : 'Aura Receipt'} · ${dims.width} × ${dims.height} px · seed #${String(current.seedOffset).padStart(4, '0')}`;
      summary.textContent = `${aura.subject}: ${aura.title} · ${aura.score}% ${aura.vibeLabel} energy. ${aura.traits.join(' · ')}. Lucky number ${aura.luckyNumber}. Mantra: ${aura.mantra}`;
      rerollRow.querySelector('#aura-seed-note').textContent = `Aura seed #${String(current.seedOffset).padStart(4, '0')} · ${aura.colorName}`;
      themeField.hidden = current.format !== 'receipt';
    }

    function syncUi(forceText = false) {
      const current = state();
      if (forceText && subjectField.input.value !== current.subject) subjectField.input.value = current.subject;
      if (forceText && intentionField.input.value !== current.intention) intentionField.input.value = current.intention;
      vibeGroup.setValue(current.vibe);
      formatGroup.setValue(current.format);
      themeGroup.setValue(current.theme);
      creditSwitch.setChecked(current.credit);
      frame.setMaxWidth(currentDims().fitWidth);
      syncSummary();
    }

    function scheduleDraw() {
      syncSummary();
      if (signal.aborted || drawFrame !== null) return;
      const raf = win?.requestAnimationFrame ?? globalThis.requestAnimationFrame;
      if (typeof raf !== 'function') {
        drawPreview();
        return;
      }
      drawFrame = raf(() => {
        drawFrame = null;
        drawPreview();
      });
    }

    function drawPreview() {
      if (signal.aborted) return;
      try {
        const dims = currentDims();
        paintPreview({
          frame,
          logicalWidth: dims.width,
          logicalHeight: dims.height,
          win,
          lowPerformance: settings.get().lowPerformance === true,
          render: (ctx, W, H) => renderAura(ctx, W, H, state(), currentAura()),
        });
      } catch {
        if (!drawFailed) {
          drawFailed = true;
          notify({ type: 'error', title: 'Preview unavailable', message: 'This browser could not draw the preview. Export may not work here.' });
        }
      }
    }

    function setState(patch) {
      const current = state();
      const next = normalizeAuraState({ ...current, ...patch }, baseDefaults);
      if (JSON.stringify(next) === JSON.stringify(current)) return;
      session.update(next);
      syncUi();
      scheduleDraw();
    }

    rerollBtn.addEventListener('click', () => {
      setState({ seedOffset: (state().seedOffset + 1) % (MAX_SEED_OFFSET + 1) });
    }, { signal });

    let copyBusy = false;
    copyBtn.addEventListener('click', async () => {
      if (copyBusy) return;
      const validation = validateAuraState(state());
      if (!validation.ok) {
        notify({ type: 'info', title: 'Add a name first', message: validation.issues[0].message });
        return;
      }
      copyBusy = true;
      try {
        await copyWithFallback(buildAuraReadingText(state(), currentAura()), {
          notify,
          copyFallback,
          title: 'Copy your aura reading',
          successMessage: 'Aura reading copied to clipboard.',
        });
      } finally {
        copyBusy = false;
      }
    }, { signal });

    function onSettingsChange() {
      scheduleDraw();
    }
    if (typeof settings.addEventListener === 'function') {
      settings.addEventListener('change', onSettingsChange, { signal: lifecycle.signal });
    }

    root.replaceChildren(page);
    syncUi(true);
    scheduleDraw();

    let resizeObserver = null;
    if (typeof win?.ResizeObserver === 'function') {
      resizeObserver = new win.ResizeObserver(() => scheduleDraw());
      resizeObserver.observe(frame.fit);
    } else if (typeof win?.addEventListener === 'function') {
      win.addEventListener('resize', scheduleDraw, { signal: lifecycle.signal, passive: true });
    }

    notifyDraftLoadError(session.loadError, notify, 'Your saved aura reading could not be loaded. Starting fresh.');

    const instance = {
      serialize() {
        return { state: { ...state() } };
      },
      restore(payload) {
        const raw = payload && typeof payload === 'object' && payload.state && typeof payload.state === 'object' ? payload.state : payload;
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
        const next = normalizeAuraState(raw, baseDefaults);
        session.update(next);
        syncUi(true);
        scheduleDraw();
        return true;
      },
      destroy() {
        lifecycle.abort();
        if (drawFrame !== null) {
          const cancel = win?.cancelAnimationFrame ?? globalThis.cancelAnimationFrame;
          if (typeof cancel === 'function') cancel(drawFrame);
          drawFrame = null;
        }
        if (resizeObserver) resizeObserver.disconnect();
        resizeObserver = null;
        session.destroy();
      },
    };
    return instance;
  })();
}

export default {
  id: TOOL_ID,
  async mount(context) {
    const instance = await buildAura(context);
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
