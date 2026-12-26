import { h } from '../../ui/dom.js';
import { icon } from '../../ui/icons.js';
import { chipGroup, studioHeader, switchControl, textField } from '../shared/controls.js';
import { createDraftSession, notifyDraftLoadError } from '../shared/text-tool.js';
import {
  createCanvasFrame,
  createExportStatus,
  createPreviewActions,
  deliverImageDownload,
  deliverImageShare,
  paintPreview,
  rangeField,
} from '../shared/studio-kit.js';
import { createPixelClient } from '../shared/pixel-client.js';
import { drawCredit } from '../shared/credit.js';
import { drawImageCover, releaseCanvas } from '../../utils/canvas.js';
import { canvasToBlob, exportFilename } from '../../utils/export.js';
import { createHistory } from '../../utils/history.js';
import {
  clampLayerPosition,
  nudgeLayerNormalized,
  pointerToNormalized,
} from '../../utils/layers.js';
import {
  ALLOWED_IMAGE_TYPES,
  decodeImageBlob,
  makeMediaId,
  validateImageDimensions,
  validateImageFile,
} from '../../utils/media.js';
import {
  DEFAULT_LAYERS,
  DEFAULT_STATE,
  LAYER_COLORS,
  MAX_FONT_SIZE,
  MAX_INTENSITY,
  MAX_LAYER_TEXT,
  MAX_LAYERS,
  MAX_SEED,
  MIN_FONT_SIZE,
  TOOL_ID,
  addLayer,
  normalizeFriedState,
  normalizeLayers,
  validateFriedState,
} from './state.js';
import {
  DEFAULT_HEIGHT,
  DEFAULT_WIDTH,
  LAYER_MARGIN,
  PREVIEW_MAX_EDGE,
  PREVIEW_MAX_EDGE_LOW,
  drawFriedBackdrop,
  drawFriedLayers,
  exportDimensions,
  layerAtPoint,
  previewSourceSize,
  renderFried,
} from './render.js';

let active = null;

function buildFried(context) {
  const { root, tool, signal, settings, notify, drafts, document: doc = globalThis.document, window: win = globalThis.window } = context;
  const baseDefaults = {
    ...DEFAULT_STATE,
    credit: settings.get().creditTag === true,
    layers: DEFAULT_LAYERS.map((layer) => ({ ...layer })),
  };
  const lifecycle = new AbortController();
  const pixelClient = createPixelClient();

  return (async () => {
    const session = await createDraftSession(context, {
      defaults: baseDefaults,
      sanitize: (raw, base) => normalizeFriedState(raw, base),
      debounceMs: 450,
    });
    const state = () => session.state;

    let imageHandle = null;
    let photoNotice = '';
    let photoBusy = false;

    async function loadSavedPhoto() {
      const id = state().imageId;
      if (!id) return;
      try {
        const blob = await drafts.getMedia(id);
        if (!blob) {
          photoNotice = 'Your saved photo could not be found. Add it again to continue.';
        } else {
          imageHandle = await decodeImageBlob(blob, { document: doc });
          if (signal.aborted) {
            imageHandle.close();
            imageHandle = null;
            return;
          }
        }
      } catch {
        photoNotice = 'Your saved photo could not be opened. Add it again to continue.';
      }
      if (!imageHandle && state().imageId) {
        session.update(normalizeFriedState({ ...state(), imageId: null, imageName: '' }, baseDefaults));
        session.scheduleCurrent();
      }
    }
    if (state().imageId) await loadSavedPhoto();

    let history = createHistory(state().layers, 30);

    const page = h('div', { class: 'page studio-page fried-page', dataset: { tool: tool.id } });
    page.append(studioHeader({ tool, lead: 'Upload a photo, deep-fry it in a worker, then stack bold draggable captions. Drag on the preview, nudge with keys or buttons, and undo any move.' }));

    const layout = h('div', { class: 'studio-layout' });
    const frame = createCanvasFrame({ maxWidth: 500, ariaLabel: 'Deep-fried meme preview' });
    frame.canvas.classList.add('fried-preview-canvas');
    frame.canvas.tabIndex = 0;
    frame.canvas.setAttribute('aria-label', 'Deep-fried meme preview. Drag a text layer, or focus the preview and use the arrow keys to move the selected layer.');

    const metaLeft = h('span', { id: 'fried-meta' });
    const metaRight = h('span', { id: 'fried-base-meta' });
    const meta = h('div', { class: 'canvas-meta' }, metaLeft, metaRight);
    const processing = h('p', { class: 'field__hint fried-processing', id: 'fried-processing', attrs: { role: 'status', 'aria-live': 'polite' } });
    const hint = h('p', { class: 'studio-footnote', text: 'Tip: drag a caption on the preview. Select one in the layer list and use the nudge buttons or arrow keys when the preview is focused.' });
    const exportStatus = createExportStatus();
    let exportBusy = false;
    let drawFailed = false;

    function currentDimensions() {
      if (imageHandle) return exportDimensions(imageHandle.width, imageHandle.height);
      return { width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT };
    }

    function baseSource() {
      if (!imageHandle) return null;
      if (state().intensity > 0 && fryCanvas) return fryCanvas;
      return imageHandle.source;
    }

    function scheduleDraw() {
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
        const dims = currentDimensions();
        paintPreview({
          frame,
          logicalWidth: dims.width,
          logicalHeight: dims.height,
          win,
          lowPerformance: settings.get().lowPerformance === true,
          render: (ctx, W, H) => renderFried(ctx, W, H, {
            layers: state().layers,
            base: baseSource(),
            selectedId: state().selectedLayerId,
            credit: state().credit,
          }),
        });
        metaLeft.textContent = `${dims.width} × ${dims.height} px · intensity ${state().intensity.toFixed(1)} · seed ${state().seed}`;
      } catch {
        if (!drawFailed) {
          drawFailed = true;
          notify({ type: 'error', title: 'Preview unavailable', message: 'This browser could not draw the preview. Export may not work here.' });
        }
      }
    }

    // ---------- Deep-fry preview computation ----------
    let fryCanvas = null;
    let fryToken = 0;
    let fryTimer = null;
    let frying = false;
    let fryErrorNotified = false;

    function updateFryStatus() {
      const hasImage = Boolean(imageHandle);
      const active = state().intensity > 0;
      metaRight.textContent = `Pixel work: ${pixelClient.mode === 'worker' ? 'worker' : 'main thread'}`;
      if (!hasImage) {
        processing.textContent = 'Upload a photo to deep-fry it. Text layers work without a photo.';
      } else if (!active) {
        processing.textContent = 'Deep-fry is off (intensity 0). The photo is shown as uploaded.';
      } else if (frying) {
        processing.textContent = 'Frying preview…';
      } else {
        processing.textContent = `Preview fried on the ${pixelClient.mode === 'worker' ? 'worker' : 'main thread'}.`;
      }
    }

    function queueFryRefresh(delay = 120) {
      if (fryTimer !== null) {
        clearTimeout(fryTimer);
        fryTimer = null;
      }
      if (delay <= 0) {
        void refreshFryPreview();
        return;
      }
      fryTimer = setTimeout(() => {
        fryTimer = null;
        void refreshFryPreview();
      }, delay);
    }

    async function refreshFryPreview() {
      if (signal.aborted) return;
      const token = ++fryToken;
      if (!imageHandle || state().intensity <= 0) {
        if (fryCanvas) {
          releaseCanvas(fryCanvas);
          fryCanvas = null;
        }
        frying = false;
        updateFryStatus();
        scheduleDraw();
        return;
      }
      const maxEdge = settings.get().lowPerformance === true ? PREVIEW_MAX_EDGE_LOW : PREVIEW_MAX_EDGE;
      const sourceSize = previewSourceSize(imageHandle.width, imageHandle.height, maxEdge);
      const canvas = doc.createElement('canvas');
      canvas.width = sourceSize.width;
      canvas.height = sourceSize.height;
      frying = true;
      updateFryStatus();
      try {
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('Canvas is not available in this browser.');
        drawImageCover(ctx, imageHandle.source, 0, 0, sourceSize.width, sourceSize.height);
        const imageData = ctx.getImageData(0, 0, sourceSize.width, sourceSize.height);
        const result = await pixelClient.processFry(
          { data: imageData.data, width: sourceSize.width, height: sourceSize.height },
          { intensity: state().intensity, seed: state().seed },
        );
        if (token !== fryToken || signal.aborted) {
          releaseCanvas(canvas);
          return;
        }
        const output = ctx.createImageData(result.width, result.height);
        output.data.set(result.data);
        ctx.putImageData(output, 0, 0);
        if (fryCanvas) releaseCanvas(fryCanvas);
        fryCanvas = canvas;
        fryErrorNotified = false;
      } catch (error) {
        releaseCanvas(canvas);
        if (token !== fryToken || signal.aborted) return;
        if (fryCanvas) {
          releaseCanvas(fryCanvas);
          fryCanvas = null;
        }
        if (!fryErrorNotified) {
          fryErrorNotified = true;
          notify({
            type: 'error',
            title: 'Photo could not be deep-fried',
            message: error?.message || 'The photo could not be processed for the preview. The original photo is still shown.',
          });
        }
      }
      if (token !== fryToken || signal.aborted) return;
      frying = false;
      updateFryStatus();
      scheduleDraw();
    }

    // ---------- Preview actions ----------
    function renderExportCanvas(ctx, W, H) {
      drawFriedBackdrop(ctx, W, H);
      drawFriedLayers(ctx, W, H, state().layers);
      drawCredit(ctx, W, H, state(), { bg: '#0b0504', fg: '#fff5e6' }, { margin: Math.round(W * 0.03) });
    }

    async function createExportBlob() {
      const dims = currentDimensions();
      const W = dims.width;
      const H = dims.height;
      const canvas = doc.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      try {
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas is not available in this browser.');
        drawFriedBackdrop(ctx, W, H);
        if (imageHandle) {
          drawImageCover(ctx, imageHandle.source, 0, 0, W, H);
          if (state().intensity > 0) {
            const imageData = ctx.getImageData(0, 0, W, H);
            const result = await pixelClient.processFry(
              { data: imageData.data, width: W, height: H },
              { intensity: state().intensity, seed: state().seed },
            );
            const processed = ctx.createImageData(result.width, result.height);
            processed.data.set(result.data);
            ctx.putImageData(processed, 0, 0);
          }
          drawFriedLayers(ctx, W, H, state().layers);
          drawCredit(ctx, W, H, state(), { bg: '#0b0504', fg: '#fff5e6' }, { margin: Math.round(W * 0.03) });
        } else {
          renderExportCanvas(ctx, W, H);
        }
        return await canvasToBlob(canvas, { type: 'image/png' });
      } finally {
        releaseCanvas(canvas);
      }
    }

    function exportBlocked() {
      const check = validateFriedState(state());
      if (!check.ok) {
        notify({ type: 'info', title: 'Meme needs a little more', message: check.message });
        return true;
      }
      return false;
    }

    const actions = createPreviewActions({
      onDownload: async () => {
        if (exportBusy || exportBlocked()) return;
        exportBusy = true;
        try {
          exportStatus.set('working', 'Frying and rendering export…');
          const blob = await createExportBlob();
          await deliverImageDownload({
            blob,
            filename: exportFilename(TOOL_ID, 'meme', 'png'),
            notify,
            status: exportStatus,
          });
        } catch (error) {
          exportStatus.set('error', 'Export failed.');
          notify({ type: 'error', title: 'Export failed', message: error?.message || 'The meme image could not be created.' });
        } finally {
          exportBusy = false;
        }
      },
      onShare: async () => {
        if (exportBusy || exportBlocked()) return;
        exportBusy = true;
        try {
          exportStatus.set('working', 'Frying and rendering export…');
          const blob = await createExportBlob();
          await deliverImageShare({
            blob,
            filename: exportFilename(TOOL_ID, 'meme', 'png'),
            title: 'Deep-fried meme',
            text: 'A deep-fried meme made with Vireo Studio.',
            notify,
            status: exportStatus,
          });
        } catch (error) {
          exportStatus.set('error', 'Share failed.');
          notify({ type: 'error', title: 'Share failed', message: error?.message || 'The meme image could not be created for sharing.' });
        } finally {
          exportBusy = false;
        }
      },
      onReset: async () => {
        const confirmed = await context.confirm({
          title: 'Reset Deep-Fried Meme Editor?',
          description: 'This clears your photo, captions, undo history, fry settings and credit choice from this studio. The saved photo is removed from local storage too.',
          confirmLabel: 'Reset studio',
          cancelLabel: 'Keep my meme',
          danger: true,
        });
        if (!confirmed || signal.aborted) return;
        const previousId = state().imageId;
        if (imageHandle) {
          imageHandle.close();
          imageHandle = null;
        }
        if (fryCanvas) {
          releaseCanvas(fryCanvas);
          fryCanvas = null;
        }
        fryToken += 1;
        if (fryTimer !== null) {
          clearTimeout(fryTimer);
          fryTimer = null;
        }
        frying = false;
        photoNotice = '';
        const fresh = normalizeFriedState({}, baseDefaults);
        session.update(fresh);
        history = createHistory(fresh.layers, 30);
        session.scheduleCurrent();
        await session.flush();
        if (previousId) void drafts.deleteMedia(previousId).catch(() => {});
        syncUi(true);
        syncLayerEditor({ forceText: true, rebuild: true });
        updatePhotoUi();
        updateFryStatus();
        scheduleDraw();
      },
    });

    const previewPanel = h('section', { class: 'preview-panel', attrs: { 'aria-label': 'Meme preview' } },
      frame.stage, meta, processing, hint, actions.element, exportStatus.element);

    // ---------- Controls ----------
    const controls = h('section', { class: 'control-panel', attrs: { 'aria-label': 'Meme controls' } });
    controls.append(h('div', { class: 'control-panel__head' },
      h('div', null,
        h('h2', { class: 'control-panel__title', text: 'Meme controls' }),
        h('p', { class: 'control-panel__hint', text: 'Upload a photo, fry it, then add and place captions.' }))));
    controls.append(session.saveUi.element);

    // Photo upload
    const photoInput = h('input', {
      id: 'fried-photo-input',
      type: 'file',
      class: 'file-picker__input',
      accept: ALLOWED_IMAGE_TYPES.join(','),
      attrs: { 'aria-describedby': 'fried-photo-meta' },
    });
    const photoLabelText = h('span', { text: 'Choose photo' });
    const photoLabel = h('label', { class: 'btn btn--ghost btn--small file-picker__label', htmlFor: 'fried-photo-input' },
      icon('upload', { size: 16 }), photoLabelText);
    const removePhotoBtn = h('button', { id: 'fried-photo-remove', class: 'btn btn--quiet btn--small', type: 'button', hidden: true },
      icon('trash', { size: 16 }), 'Remove photo');
    const photoMeta = h('p', { class: 'upload-well__meta', id: 'fried-photo-meta' });
    const photoWell = h('div', { class: 'upload-well' },
      h('div', { class: 'upload-well__row' },
        h('span', { class: 'file-picker' }, photoInput, photoLabel),
        removePhotoBtn),
      photoMeta);

    function setPhotoBusy(busy) {
      photoBusy = busy;
      photoInput.disabled = busy;
      photoLabelText.textContent = busy ? 'Reading photo…' : 'Choose photo';
    }

    function updatePhotoUi() {
      if (imageHandle) {
        const dims = currentDimensions();
        photoMeta.textContent = `${state().imageName || 'Photo'} · ${imageHandle.width}×${imageHandle.height} px · export ${dims.width}×${dims.height} px. Stored on this device.`;
      } else {
        photoMeta.textContent = photoNotice || 'Optional. JPG, PNG, WebP or GIF up to 12 MB. The photo stays on this device.';
      }
      removePhotoBtn.hidden = !imageHandle;
    }

    async function handlePhotoFile(file) {
      if (!file || photoBusy) return;
      const check = validateImageFile(file);
      if (!check.ok) {
        notify({ type: 'error', title: 'Photo not added', message: check.message });
        return;
      }
      setPhotoBusy(true);
      let decoded = null;
      try {
        decoded = await decodeImageBlob(file, { document: doc });
        const dimensionCheck = validateImageDimensions(decoded.width, decoded.height);
        if (!dimensionCheck.ok) {
          decoded.close();
          decoded = null;
          notify({ type: 'error', title: 'Photo not added', message: dimensionCheck.message });
          return;
        }
        if (signal.aborted) {
          decoded.close();
          decoded = null;
          return;
        }
        const newId = makeMediaId();
        try {
          await drafts.putMedia(newId, file);
        } catch (error) {
          decoded.close();
          decoded = null;
          notify({
            type: 'error',
            title: 'Photo not stored',
            message: error?.code === 'quota'
              ? 'Local storage is full. The photo was not added. Remove old drafts or use a smaller image.'
              : 'This browser could not store the photo. The photo was not added.',
          });
          return;
        }
        if (signal.aborted) {
          decoded.close();
          decoded = null;
          void drafts.deleteMedia(newId).catch(() => {});
          return;
        }
        const previousId = state().imageId;
        const previousHandle = imageHandle;
        imageHandle = decoded;
        decoded = null;
        photoNotice = '';
        fryToken += 1;
        if (fryCanvas) {
          releaseCanvas(fryCanvas);
          fryCanvas = null;
        }
        setState({ imageId: newId, imageName: file.name || 'Photo' }, { silent: true });
        updatePhotoUi();
        queueFryRefresh(0);
        scheduleDraw();
        session.scheduleCurrent();
        const saved = await session.flush();
        if (previousHandle) previousHandle.close();
        if (saved && previousId) void drafts.deleteMedia(previousId).catch(() => {});
      } catch (error) {
        if (decoded) decoded.close();
        notify({
          type: 'error',
          title: 'Photo not added',
          message: error?.message || 'The image could not be read. Try another file.',
        });
      } finally {
        setPhotoBusy(false);
        updatePhotoUi();
      }
    }

    async function removePhoto() {
      if (photoBusy || !imageHandle) return;
      const previousId = state().imageId;
      const previousHandle = imageHandle;
      imageHandle = null;
      photoNotice = '';
      fryToken += 1;
      if (fryCanvas) {
        releaseCanvas(fryCanvas);
        fryCanvas = null;
      }
      frying = false;
      setState({ imageId: null, imageName: '' }, { silent: true });
      updatePhotoUi();
      updateFryStatus();
      scheduleDraw();
      session.scheduleCurrent();
      const saved = await session.flush();
      previousHandle.close();
      if (saved && previousId) void drafts.deleteMedia(previousId).catch(() => {});
    }

    photoInput.addEventListener('change', () => {
      const file = photoInput.files && photoInput.files[0];
      photoInput.value = '';
      if (file) void handlePhotoFile(file);
    }, { signal });
    removePhotoBtn.addEventListener('click', () => { void removePhoto(); }, { signal });
    updatePhotoUi();
    controls.append(photoWell);

    // Text layers list
    const layerButtons = new Map();
    const layerList = h('div', { class: 'fried-layers', id: 'fried-layers', attrs: { role: 'group', 'aria-label': 'Text layers' } });
    const addLayerBtn = h('button', { id: 'fried-add-layer', class: 'btn btn--ghost btn--small', type: 'button' },
      icon('plus', { size: 16 }), 'Add text layer');
    const layersHead = h('div', { class: 'fried-layers-head' },
      h('h3', { class: 'control-panel__subtitle', text: 'Text layers' }),
      addLayerBtn);
    controls.append(layersHead, layerList);

    function rebuildLayerList() {
      const current = state();
      layerButtons.clear();
      const buttons = current.layers.map((layer, index) => {
        const label = layer.text.trim() || 'Empty text';
        const short = label.length > 28 ? `${label.slice(0, 26)}…` : label;
        const button = h('button', {
          class: 'chip fried-layer-chip',
          type: 'button',
          dataset: { layerId: layer.id, index: String(index) },
          attrs: { 'aria-pressed': String(layer.id === current.selectedLayerId), 'aria-label': `Select text layer ${index + 1}: ${label}` },
        }, h('span', { class: 'fried-layer-chip__index', text: `${index + 1}` }), h('span', { text: short }));
        layerButtons.set(layer.id, button);
        return button;
      });
      layerList.replaceChildren(...buttons);
    }

    layerList.addEventListener('click', (event) => {
      const button = event.target.closest?.('button[data-layer-id]');
      if (!button) return;
      selectLayer(button.dataset.layerId);
      button.focus();
    }, { signal });

    // Layer editor
    const selected = () => state().layers.find((layer) => layer.id === state().selectedLayerId) ?? state().layers[0];
    const layerTextField = textField({
      id: 'fried-layer-text',
      label: 'Layer text',
      value: selected().text,
      placeholder: 'Write a caption…',
      multiline: true,
      rows: 2,
      maxLength: MAX_LAYER_TEXT,
      hint: 'Draws in a heavy display font with a dark outline.',
      signal,
      onInput: (value) => {
        if (selected().text === value) return;
        updateSelectedLayer({ text: value });
      },
    });
    const sizeField = rangeField({
      id: 'fried-layer-size',
      label: 'Text size',
      min: MIN_FONT_SIZE,
      max: MAX_FONT_SIZE,
      step: 0.5,
      value: selected().fontSize,
      format: (value) => `${Number(value).toFixed(1)}%`,
      signal,
      onInput: (value) => updateSelectedLayer({ fontSize: value }),
    });
    const colorGroup = chipGroup({
      label: 'Text color',
      value: selected().color,
      options: LAYER_COLORS.map((color) => ({ id: color.id, label: color.label, swatches: [color.id] })),
      signal,
      onChange: (id) => updateSelectedLayer({ color: id }),
    });
    const posReadout = h('p', { class: 'field__hint fried-pos', id: 'fried-layer-pos' });
    const nudgeButton = (direction, label, glyph) => h('button', {
      id: `fried-nudge-${direction}`,
      class: 'btn btn--ghost btn--small fried-nudge-btn',
      type: 'button',
      text: glyph,
      attrs: { 'aria-label': `Move selected layer ${label}`, title: `Move ${label}` },
    });
    const nudgeUp = nudgeButton('up', 'up', '↑');
    const nudgeLeft = nudgeButton('left', 'left', '←');
    const nudgeCenter = h('button', {
      id: 'fried-nudge-center',
      class: 'btn btn--ghost btn--small fried-nudge-btn',
      type: 'button',
      text: '◎',
      attrs: { 'aria-label': 'Center selected layer', title: 'Center layer' },
    });
    const nudgeRight = nudgeButton('right', 'right', '→');
    const nudgeDown = nudgeButton('down', 'down', '↓');
    const nudgePad = h('div', { class: 'fried-nudge-pad', attrs: { role: 'group', 'aria-label': 'Move selected layer' } },
      h('span'), nudgeUp, h('span'), nudgeLeft, nudgeCenter, nudgeRight, h('span'), nudgeDown, h('span'));

    const deleteLayerBtn = h('button', { id: 'fried-layer-delete', class: 'btn btn--quiet btn--small', type: 'button' },
      icon('trash', { size: 16 }), 'Delete layer');
    const undoBtn = h('button', { id: 'fried-undo', class: 'btn btn--ghost btn--small', type: 'button' }, '↶ Undo');
    const redoBtn = h('button', { id: 'fried-redo', class: 'btn btn--ghost btn--small', type: 'button' }, '↷ Redo');

    const layerEditor = h('div', { class: 'fried-layer-editor', attrs: { 'aria-label': 'Selected text layer' } },
      layerTextField.element,
      sizeField.element,
      h('div', { class: 'field' },
        h('span', { class: 'field__label', text: 'Text color' }),
        h('div', { id: 'fried-layer-colors' }, colorGroup.element)),
      h('div', { class: 'fried-position-row' },
        h('div', null, h('span', { class: 'field__label', text: 'Position' }), posReadout),
        nudgePad,
        deleteLayerBtn),
      h('div', { class: 'fried-history-row' }, undoBtn, redoBtn));
    controls.append(layerEditor);

    // Fry sliders
    const intensityField = rangeField({
      id: 'fried-intensity',
      label: 'Deep-fry intensity',
      min: 0,
      max: MAX_INTENSITY,
      step: 0.5,
      value: state().intensity,
      hint: '0 turns the effect off. Higher values add saturation, contrast, posterisation and grain.',
      format: (value) => `${Number(value).toFixed(1)} / ${MAX_INTENSITY}`,
      signal,
      onInput: (value) => {
        if (state().intensity === value) return;
        setState({ intensity: value });
        queueFryRefresh();
      },
    });
    const seedField = rangeField({
      id: 'fried-seed',
      label: 'Fry seed',
      min: 0,
      max: MAX_SEED,
      step: 1,
      value: state().seed,
      hint: 'The seed controls the random grain and color flare. The same seed gives the same result.',
      format: (value) => String(Math.round(value)),
      signal,
      onInput: (value) => {
        if (state().seed === value) return;
        setState({ seed: value });
        queueFryRefresh();
      },
    });
    controls.append(intensityField.element, seedField.element);

    const creditSwitch = switchControl({
      id: 'fried-credit',
      label: 'Credit tag on export',
      description: 'Adds a small “Made with Vireo Studio” tag to the exported image.',
      checked: state().credit,
      signal,
      onChange: (checked) => setState({ credit: checked }),
    });
    controls.append(creditSwitch.element);
    controls.append(h('p', { class: 'studio-footnote', text: 'Only upload photos you have the right to use. Deep-fried memes are for fun and commentary.' }));

    layout.append(previewPanel, controls);
    page.append(layout);

    // ---------- State helpers ----------
    function syncUi(force = false) {
      const current = state();
      if (force) {
        intensityField.setValue(current.intensity);
        seedField.setValue(current.seed);
      }
      creditSwitch.setChecked(current.credit);
      updatePhotoUi();
    }

    function syncLayerEditor({ forceText = false, rebuild = false } = {}) {
      const current = state();
      const layer = selected();
      if (rebuild) rebuildLayerList();
      else {
        for (const [id, button] of layerButtons) button.setAttribute('aria-pressed', String(id === current.selectedLayerId));
      }
      if (forceText || doc.activeElement !== layerTextField.input) layerTextField.input.value = layer.text;
      else if (layerTextField.input.value !== layer.text && doc.activeElement !== layerTextField.input) layerTextField.input.value = layer.text;
      sizeField.setValue(layer.fontSize);
      colorGroup.setValue(layer.color);
      posReadout.textContent = `x ${Math.round(layer.x * 100)}% · y ${Math.round(layer.y * 100)}%`;
      undoBtn.disabled = !history.canUndo;
      redoBtn.disabled = !history.canRedo;
      deleteLayerBtn.disabled = current.layers.length <= 1;
      addLayerBtn.disabled = current.layers.length >= MAX_LAYERS;
      const chip = layerButtons.get(layer.id);
      if (chip) {
        const label = layer.text.trim() || 'Empty text';
        const short = label.length > 28 ? `${label.slice(0, 26)}…` : label;
        const spans = chip.querySelectorAll('span');
        if (spans[1]) spans[1].textContent = short;
        chip.setAttribute('aria-label', `Select text layer ${current.layers.indexOf(layer) + 1}: ${label}`);
      }
    }

    function selectLayer(id) {
      const current = state();
      if (!current.layers.some((layer) => layer.id === id) || current.selectedLayerId === id) return;
      session.update(normalizeFriedState({ ...current, selectedLayerId: id }, baseDefaults));
      syncLayerEditor({ forceText: true });
      scheduleDraw();
    }

    /** Commit a layer change to undo history and update the UI. */
    function commitLayers(nextLayers, selectedId = null) {
      const current = state();
      const normalized = normalizeLayers(nextLayers, DEFAULT_LAYERS);
      history.commit(normalized);
      const committed = history.current;
      const wanted = selectedId ?? current.selectedLayerId;
      const nextSelected = committed.some((layer) => layer.id === wanted) ? wanted : committed[0].id;
      const next = normalizeFriedState({ ...current, layers: committed, selectedLayerId: nextSelected }, baseDefaults);
      if (JSON.stringify(next) === JSON.stringify(current)) {
        syncLayerEditor({ forceText: false });
        return;
      }
      session.update(next);
      syncUi();
      syncLayerEditor({ forceText: true, rebuild: true });
      scheduleDraw();
    }

    function updateSelectedLayer(patch) {
      const current = state();
      const id = current.selectedLayerId;
      const nextLayers = current.layers.map((layer) => (layer.id === id ? { ...layer, ...patch } : layer));
      commitLayers(nextLayers);
    }

    function setState(patch, { silent = false } = {}) {
      const current = state();
      const next = normalizeFriedState({ ...current, ...patch }, baseDefaults);
      if (JSON.stringify(next) === JSON.stringify(current)) return;
      session.update(next);
      if (!silent) syncUi();
      scheduleDraw();
    }

    function undo() {
      const restored = history.undo();
      if (!restored) return;
      const current = state();
      const wanted = current.selectedLayerId;
      const nextSelected = restored.some((layer) => layer.id === wanted) ? wanted : restored[0].id;
      const next = normalizeFriedState({ ...current, layers: restored, selectedLayerId: nextSelected }, baseDefaults);
      session.update(next);
      syncUi();
      syncLayerEditor({ forceText: true, rebuild: true });
      scheduleDraw();
    }

    function redo() {
      const restored = history.redo();
      if (!restored) return;
      const current = state();
      const wanted = current.selectedLayerId;
      const nextSelected = restored.some((layer) => layer.id === wanted) ? wanted : restored[0].id;
      const next = normalizeFriedState({ ...current, layers: restored, selectedLayerId: nextSelected }, baseDefaults);
      session.update(next);
      syncUi();
      syncLayerEditor({ forceText: true, rebuild: true });
      scheduleDraw();
    }

    undoBtn.addEventListener('click', undo, { signal });
    redoBtn.addEventListener('click', redo, { signal });

    addLayerBtn.addEventListener('click', () => {
      const current = state();
      if (current.layers.length >= MAX_LAYERS) return;
      const nextLayers = addLayer(current.layers);
      const newest = nextLayers[nextLayers.length - 1];
      commitLayers(nextLayers, newest.id);
    }, { signal });

    deleteLayerBtn.addEventListener('click', () => {
      const current = state();
      if (current.layers.length <= 1) return;
      const index = current.layers.findIndex((layer) => layer.id === current.selectedLayerId);
      const nextLayers = current.layers.filter((layer) => layer.id !== current.selectedLayerId);
      const neighbor = nextLayers[Math.min(Math.max(index, 0), nextLayers.length - 1)];
      commitLayers(nextLayers, neighbor.id);
    }, { signal });

    function nudgeSelected(key, step = 0.02) {
      const current = state();
      const layer = selected();
      const moved = nudgeLayerNormalized(layer, key, step, { margin: LAYER_MARGIN });
      if (moved.x === layer.x && moved.y === layer.y) return;
      updateSelectedLayer({ x: moved.x, y: moved.y });
    }

    nudgeUp.addEventListener('click', () => nudgeSelected('ArrowUp'), { signal });
    nudgeDown.addEventListener('click', () => nudgeSelected('ArrowDown'), { signal });
    nudgeLeft.addEventListener('click', () => nudgeSelected('ArrowLeft'), { signal });
    nudgeRight.addEventListener('click', () => nudgeSelected('ArrowRight'), { signal });
    nudgeCenter.addEventListener('click', () => updateSelectedLayer({ x: 0.5, y: 0.5 }), { signal });

    frame.canvas.addEventListener('keydown', (event) => {
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      nudgeSelected(event.key, event.shiftKey ? 0.05 : 0.02);
    }, { signal });

    // ---------- Pointer dragging ----------
    let drag = null;

    function updatePosReadout() {
      const layer = selected();
      posReadout.textContent = `x ${Math.round(layer.x * 100)}% · y ${Math.round(layer.y * 100)}%`;
    }

    function setLayersDuringDrag(nextLayers) {
      const current = state();
      const next = normalizeFriedState({ ...current, layers: nextLayers }, baseDefaults);
      if (JSON.stringify(next) === JSON.stringify(current)) return;
      session.update(next);
      updatePosReadout();
      scheduleDraw();
    }

    frame.canvas.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (drag) return;
      const rect = frame.canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const point = pointerToNormalized(event.clientX, event.clientY, rect);
      const dims = currentDimensions();
      const ctx = frame.canvas.getContext('2d');
      if (!ctx) return;
      const hit = layerAtPoint(ctx, state().layers, point.x, point.y, dims.width, dims.height);
      if (!hit) return;
      event.preventDefault();
      selectLayer(hit.id);
      drag = {
        pointerId: event.pointerId,
        layerId: hit.id,
        startX: point.x,
        startY: point.y,
        originX: hit.x,
        originY: hit.y,
        moved: false,
      };
      try { frame.canvas.setPointerCapture(event.pointerId); } catch { /* capture is best effort */ }
      frame.canvas.classList.add('is-dragging');
    }, { signal });

    frame.canvas.addEventListener('pointermove', (event) => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      event.preventDefault();
      const rect = frame.canvas.getBoundingClientRect();
      const point = pointerToNormalized(event.clientX, event.clientY, rect);
      const current = state();
      const layer = current.layers.find((item) => item.id === drag.layerId);
      if (!layer) return;
      const moved = clampLayerPosition({
        x: drag.originX + (point.x - drag.startX),
        y: drag.originY + (point.y - drag.startY),
      }, LAYER_MARGIN);
      if (moved.x === layer.x && moved.y === layer.y) return;
      drag.moved = true;
      setLayersDuringDrag(current.layers.map((item) => (item.id === layer.id ? { ...item, x: moved.x, y: moved.y } : item)));
    }, { signal });

    function finishDrag(event, cancelled) {
      if (!drag) return;
      if (event && event.pointerId !== undefined && event.pointerId !== drag.pointerId) return;
      const finished = drag;
      drag = null;
      frame.canvas.classList.remove('is-dragging');
      try { frame.canvas.releasePointerCapture(finished.pointerId); } catch { /* already released */ }
      const current = state();
      if (cancelled) {
        // Pointer cancellation restores the position from before this drag.
        const restored = history.current;
        const next = normalizeFriedState({ ...current, layers: restored }, baseDefaults);
        session.update(next);
        syncUi();
        syncLayerEditor({ forceText: false });
        scheduleDraw();
        return;
      }
      if (!finished.moved) {
        scheduleDraw();
        return;
      }
      const committed = history.commit(current.layers);
      if (committed) {
        const next = normalizeFriedState({ ...current, layers: history.current }, baseDefaults);
        session.update(next);
        syncUi();
        syncLayerEditor({ forceText: false, rebuild: true });
        scheduleDraw();
      }
    }

    frame.canvas.addEventListener('pointerup', (event) => finishDrag(event, false), { signal });
    frame.canvas.addEventListener('pointercancel', (event) => finishDrag(event, true), { signal });
    frame.canvas.addEventListener('lostpointercapture', (event) => finishDrag(event, false), { signal });

    function onSettingsChange() {
      updateFryStatus();
      if (imageHandle && state().intensity > 0) queueFryRefresh(0);
      scheduleDraw();
    }
    settings.addEventListener('change', onSettingsChange, { signal: lifecycle.signal });

    let drawFrame = null;
    let resizeObserver = null;

    root.replaceChildren(page);
    syncUi(true);
    syncLayerEditor({ forceText: true, rebuild: true });
    updateFryStatus();
    scheduleDraw();
    if (imageHandle && state().intensity > 0) queueFryRefresh(0);

    if (typeof win?.ResizeObserver === 'function') {
      resizeObserver = new win.ResizeObserver(() => scheduleDraw());
      resizeObserver.observe(frame.fit);
    } else if (typeof win?.addEventListener === 'function') {
      win.addEventListener('resize', scheduleDraw, { signal: lifecycle.signal, passive: true });
    }

    notifyDraftLoadError(session.loadError, notify, 'Your saved meme draft could not be loaded. Starting fresh.');
    if (photoNotice) {
      notify({ type: 'info', title: 'Saved photo not loaded', message: photoNotice });
    }

    const instance = {
      serialize() {
        return { state: normalizeFriedState(state(), baseDefaults) };
      },
      restore(payload) {
        const raw = payload && typeof payload === 'object' && payload.state && typeof payload.state === 'object' ? payload.state : payload;
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
        const next = normalizeFriedState(raw, baseDefaults);
        if (next.imageId !== state().imageId) {
          if (imageHandle) imageHandle.close();
          imageHandle = null;
          fryToken += 1;
          if (fryCanvas) {
            releaseCanvas(fryCanvas);
            fryCanvas = null;
          }
          frying = false;
          photoNotice = '';
        }
        session.update(next);
        history = createHistory(next.layers, 30);
        syncUi(true);
        syncLayerEditor({ forceText: true, rebuild: true });
        updatePhotoUi();
        updateFryStatus();
        scheduleDraw();
        if (next.imageId && !imageHandle) {
          void loadSavedPhoto().then(() => {
            if (signal.aborted) return;
            updatePhotoUi();
            updateFryStatus();
            if (imageHandle && state().intensity > 0) queueFryRefresh(0);
            scheduleDraw();
          });
        } else if (imageHandle && next.intensity > 0) {
          queueFryRefresh(0);
        }
        return true;
      },
      destroy() {
        lifecycle.abort();
        if (drawFrame !== null) {
          const cancel = win?.cancelAnimationFrame ?? globalThis.cancelAnimationFrame;
          if (typeof cancel === 'function') cancel(drawFrame);
          drawFrame = null;
        }
        if (fryTimer !== null) {
          clearTimeout(fryTimer);
          fryTimer = null;
        }
        if (resizeObserver) resizeObserver.disconnect();
        resizeObserver = null;
        pixelClient.terminate();
        if (fryCanvas) {
          releaseCanvas(fryCanvas);
          fryCanvas = null;
        }
        if (imageHandle) {
          imageHandle.close();
          imageHandle = null;
        }
        session.destroy();
      },
    };
    return instance;
  })();
}

export default {
  id: TOOL_ID,
  async mount(context) {
    const instance = await buildFried(context);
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
