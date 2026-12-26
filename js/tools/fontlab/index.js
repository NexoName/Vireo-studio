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
  rangeField,
} from '../shared/studio-kit.js';
import { releaseCanvas } from '../../utils/canvas.js';
import { canvasToBlob, exportFilename } from '../../utils/export.js';
import { FONT_STYLE_IDS, FONT_STYLES, ZALGO_MAX_INTENSITY, transformText } from '../../utils/unicode.js';
import {
  DEFAULT_STATE,
  FONT_PRESETS,
  MAX_TEXT_LENGTH,
  TOOL_ID,
  matchingPreset,
  normalizeFontLabState,
} from './state.js';
import { renderFontLabCard } from './render.js';

const CARD_WIDTH = 1080;
const CARD_HEIGHT = 1350;
const ZALGO_SEED = 'vireo-fontlab';

let active = null;

function transformedText(state) {
  return transformText(state.text, state.style, { zalgoIntensity: state.zalgoIntensity, seed: ZALGO_SEED });
}

function buildFontLab(context) {
  const { root, tool, signal, settings, notify, copyFallback, autosave, document: doc = globalThis.document, window: win = globalThis.window } = context;
  const baseDefaults = { ...DEFAULT_STATE, credit: settings.get().creditTag === true };
  const lifecycle = new AbortController();

  return (async () => {
    const session = await createDraftSession(context, {
      defaults: baseDefaults,
      sanitize: (raw, base) => normalizeFontLabState(raw, base),
      debounceMs: 450,
    });
    const state = () => session.state;

    const page = h('div', { class: 'page studio-page fontlab-page', dataset: { tool: tool.id } });
    page.append(studioHeader({ tool, lead: 'Turn plain text into bold, gothic, script, full-width or mildly cursed Unicode. Copy it anywhere, or export a clean card.' }));

    const layout = h('div', { class: 'studio-layout' });
    const frame = createCanvasFrame({ maxWidth: 470, ariaLabel: 'Font Lab card preview' });
    const previewText = h('p', {
      id: 'fontlab-preview',
      class: 'fontlab-live-preview',
      attrs: { dir: 'auto', 'aria-label': 'Styled text preview' },
    });
    const previewBox = h('div', { class: 'fontlab-output-box' },
      h('span', { class: 'eyebrow', text: 'Live text' }),
      previewText);

    const exportStatus = createExportStatus();
    let exportBusy = false;

    async function createBlob() {
      const canvas = doc.createElement('canvas');
      canvas.width = CARD_WIDTH;
      canvas.height = CARD_HEIGHT;
      try {
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas is not available in this browser.');
        renderFontLabCard(ctx, CARD_WIDTH, CARD_HEIGHT, state(), transformedText(state()));
        return await canvasToBlob(canvas, { type: 'image/png' });
      } finally {
        releaseCanvas(canvas);
      }
    }

    const actions = createPreviewActions({
      downloadLabel: 'Download PNG',
      shareLabel: 'Share image',
      onDownload: async () => {
        if (exportBusy) return;
        exportBusy = true;
        try {
          exportStatus.set('working', 'Rendering card…');
          const blob = await createBlob();
          await deliverImageDownload({
            blob,
            filename: exportFilename(TOOL_ID, 'card', 'png'),
            notify,
            status: exportStatus,
          });
        } catch (error) {
          exportStatus.set('error', 'Export failed.');
          notify({ type: 'error', title: 'Export failed', message: error?.message || 'The card could not be created.' });
        } finally {
          exportBusy = false;
        }
      },
      onShare: async () => {
        if (exportBusy) return;
        exportBusy = true;
        try {
          exportStatus.set('working', 'Rendering card…');
          const blob = await createBlob();
          await deliverImageShare({
            blob,
            filename: exportFilename(TOOL_ID, 'card', 'png'),
            title: 'Font Lab card',
            text: 'Made with Vireo Studio',
            notify,
            status: exportStatus,
          });
        } catch (error) {
          exportStatus.set('error', 'Share failed.');
          notify({ type: 'error', title: 'Share failed', message: error?.message || 'The card could not be created for sharing.' });
        } finally {
          exportBusy = false;
        }
      },
      onReset: async () => {
        const confirmed = await context.confirm({
          title: 'Reset Font Lab?',
          description: 'This replaces your text, style and curse level with a fresh starting point. Your current draft will be overwritten.',
          confirmLabel: 'Reset studio',
          cancelLabel: 'Keep my work',
          danger: true,
        });
        if (!confirmed || signal.aborted) return;
        const fresh = normalizeFontLabState({}, baseDefaults);
        session.update(fresh);
        syncUi(true);
        scheduleDraw();
      },
    });

    const copyBtn = h('button', { id: 'fontlab-copy', class: 'btn btn--primary', type: 'button' },
      icon('copy', { size: 18 }), 'Copy text');
    actions.element.prepend(copyBtn);

    const previewPanel = h('section', { class: 'preview-panel', attrs: { 'aria-label': 'Font Lab preview' } },
      frame.stage,
      previewBox,
      actions.element,
      exportStatus.element);

    // Controls
    const controls = h('section', { class: 'control-panel', attrs: { 'aria-label': 'Font controls' } });
    controls.append(h('div', { class: 'control-panel__head' },
      h('div', null,
        h('h2', { class: 'control-panel__title', text: 'Font controls' }),
        h('p', { class: 'control-panel__hint', text: 'Pick a mood or tune the style. The text updates at once.' }))));
    controls.append(session.saveUi.element);

    const counter = h('p', { class: 'field__hint', id: 'fontlab-counter' });
    const textInput = textField({
      id: 'fontlab-text',
      label: 'Your text',
      value: state().text,
      placeholder: 'Type something worth styling',
      multiline: true,
      rows: 3,
      maxLength: MAX_TEXT_LENGTH,
      signal,
      onInput: (value) => {
        if (state().text === value) return;
        setState({ text: value });
      },
    });
    controls.append(textInput.element, counter);

    const presetGroup = chipGroup({
      label: 'Mood presets',
      value: matchingPreset(state())?.id ?? '',
      options: FONT_PRESETS.map((preset) => ({ id: preset.id, label: preset.label })),
      signal,
      onChange: (id) => {
        const preset = FONT_PRESETS.find((item) => item.id === id);
        if (!preset) return;
        setState({ style: preset.style, zalgoIntensity: preset.zalgoIntensity });
      },
    });
    controls.append(h('div', { class: 'field' },
      h('span', { class: 'field__label', attrs: { 'aria-hidden': 'true' }, text: 'Mood presets' }),
      h('div', { id: 'fontlab-presets' }, presetGroup.element)));

    const styleGroup = chipGroup({
      label: 'Font style',
      value: state().style,
      options: FONT_STYLES.map((style) => ({ id: style.id, label: style.label })),
      signal,
      onChange: (id) => {
        if (!FONT_STYLE_IDS.includes(id) || state().style === id) return;
        setState({ style: id });
      },
    });
    controls.append(h('div', { class: 'field' },
      h('span', { class: 'field__label', attrs: { 'aria-hidden': 'true' }, text: 'Font style' }),
      styleGroup.element));

    const zalgoField = rangeField({
      id: 'fontlab-zalgo',
      label: 'Curse level (Zalgo)',
      min: 0,
      max: ZALGO_MAX_INTENSITY,
      step: 0.5,
      value: state().zalgoIntensity,
      hint: 'Adds stacking marks above and below letters. The limit is 5 for readable, bounded output.',
      format: (value) => value === 0 ? 'Off' : `${value} / ${ZALGO_MAX_INTENSITY}`,
      signal,
      onInput: (value) => {
        if (state().zalgoIntensity === value) return;
        setState({ zalgoIntensity: value });
      },
    });
    controls.append(zalgoField.element);

    const creditSwitch = switchControl({
      id: 'fontlab-credit',
      label: 'Credit tag on export',
      description: 'Adds “Made with Vireo Studio” to the PNG, the share text and the copied text.',
      checked: state().credit,
      signal,
      onChange: (checked) => {
        if (state().credit === checked) return;
        setState({ credit: checked });
      },
    });
    controls.append(creditSwitch.element);
    controls.append(h('p', { class: 'studio-footnote', text: 'Unicode styling may look different in apps with limited font support. The original text is kept in your draft.' }));

    layout.append(previewPanel, controls);
    page.append(layout);

    let drawFrame = null;
    let drawFailed = false;

    function syncUi(forceText = false) {
      const current = state();
      if (forceText && textInput.input.value !== current.text) textInput.input.value = current.text;
      counter.textContent = `${current.text.length} / ${MAX_TEXT_LENGTH} characters`;
      textInput.input.maxLength = MAX_TEXT_LENGTH;
      styleGroup.setValue(current.style);
      presetGroup.setValue(matchingPreset(current)?.id ?? '');
      zalgoField.setValue(current.zalgoIntensity);
      creditSwitch.setChecked(current.credit);
    }

    function updateDomPreview() {
      const text = transformedText(state());
      previewText.textContent = text || 'Styled text appears here.';
    }

    function scheduleDraw() {
      updateDomPreview();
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
        paintPreview({
          frame,
          logicalWidth: CARD_WIDTH,
          logicalHeight: CARD_HEIGHT,
          win,
          lowPerformance: settings.get().lowPerformance === true,
          render: (ctx, W, H) => renderFontLabCard(ctx, W, H, state(), transformedText(state())),
        });
      } catch (error) {
        if (!drawFailed) {
          drawFailed = true;
          notify({ type: 'error', title: 'Preview unavailable', message: 'This browser could not draw the preview. Export may not work here.' });
        }
      }
    }

    function setState(patch) {
      const current = state();
      const next = normalizeFontLabState({ ...current, ...patch }, baseDefaults);
      if (JSON.stringify(next) === JSON.stringify(current)) return;
      session.update(next);
      syncUi();
      scheduleDraw();
    }

    textInput.input.addEventListener('input', () => {
      // Keep the counter exact even when the browser enforces maxLength.
      counter.textContent = `${textInput.input.value.length} / ${MAX_TEXT_LENGTH} characters`;
    }, { signal });

    let copyBusy = false;
    copyBtn.addEventListener('click', async () => {
      if (copyBusy) return;
      const current = state();
      const transformed = transformedText(current);
      if (!transformed.trim()) {
        notify({ type: 'info', title: 'Nothing to copy yet', message: 'Add some text first.' });
        return;
      }
      const output = current.credit ? `${transformed}\n\nMade with Vireo Studio` : transformed;
      copyBusy = true;
      try {
        await copyWithFallback(output, {
          notify,
          copyFallback,
          title: 'Copy your styled text',
          successMessage: 'Styled text copied to clipboard.',
        });
      } finally {
        copyBusy = false;
      }
    }, { signal });

    function onSettingsChange() {
      if (settings.get().lowPerformance !== undefined) scheduleDraw();
    }
    if (typeof settings.addEventListener === 'function') {
      settings.addEventListener('change', onSettingsChange, { signal: lifecycle.signal });
    }

    root.replaceChildren(page);
    syncUi(true);
    updateDomPreview();
    scheduleDraw();

    let resizeObserver = null;
    if (typeof win?.ResizeObserver === 'function') {
      resizeObserver = new win.ResizeObserver(() => scheduleDraw());
      resizeObserver.observe(frame.fit);
    } else if (typeof win?.addEventListener === 'function') {
      win.addEventListener('resize', scheduleDraw, { signal: lifecycle.signal, passive: true });
    }

    notifyDraftLoadError(session.loadError, notify, 'Your saved Font Lab draft could not be loaded. Starting fresh.');

    const instance = {
      serialize() {
        return { state: { ...state() } };
      },
      restore(payload) {
        const raw = payload && typeof payload === 'object' && payload.state && typeof payload.state === 'object' ? payload.state : payload;
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
        const next = normalizeFontLabState(raw, baseDefaults);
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
    const instance = await buildFontLab(context);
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
