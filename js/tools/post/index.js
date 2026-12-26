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
  ALLOWED_IMAGE_TYPES,
  decodeImageBlob,
  makeMediaId,
  validateImageDimensions,
  validateImageFile,
} from '../../utils/media.js';
import {
  DEFAULT_STATE,
  MAX_CAPTION,
  MAX_HANDLE,
  MAX_NAME,
  MAX_STAT,
  MAX_TIMESTAMP,
  POST_PLATFORMS,
  POST_THEMES,
  TOOL_ID,
  getPostPlatform,
  normalizePostState,
  platformDimensions,
  validatePostState,
} from './state.js';
import { renderPost } from './render.js';

let active = null;

function buildPost(context) {
  const { root, tool, signal, settings, notify, copyFallback, drafts, document: doc = globalThis.document, window: win = globalThis.window } = context;
  const baseDefaults = { ...DEFAULT_STATE, credit: settings.get().creditTag === true };
  const lifecycle = new AbortController();

  return (async () => {
    const session = await createDraftSession(context, {
      defaults: baseDefaults,
      sanitize: (raw, base) => normalizePostState(raw, base),
      debounceMs: 450,
    });
    let state = () => session.state;
    const currentPlatform = () => getPostPlatform(state().platform);
    const currentDims = () => platformDimensions(state().platform);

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
        const next = normalizePostState({ ...state(), imageId: null, imageName: '' }, baseDefaults);
        session.update(next);
        session.scheduleCurrent();
      }
    }
    if (state().imageId) await loadSavedPhoto();

    const page = h('div', { class: 'page studio-page post-page', dataset: { tool: tool.id } });
    page.append(studioHeader({ tool, lead: 'Build a realistic mock social post with your own copy, photo and stats. Export a crisp PNG for a launch, meme or pitch deck.' }));

    const layout = h('div', { class: 'studio-layout' });
    const dims = currentDims();
    const frame = createCanvasFrame({ maxWidth: dims.fitWidth, ariaLabel: 'Fake social post preview' });
    const meta = h('div', { class: 'canvas-meta' },
      h('span', { id: 'post-meta' }),
      h('span', { text: 'PNG export' }));
    const exportStatus = createExportStatus();
    let exportBusy = false;

    function renderToCanvas(canvas) {
      const platform = currentPlatform();
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas is not available in this browser.');
      renderPost(ctx, platform.width, platform.height, state(), imageHandle?.source ?? null);
    }

    async function createBlob() {
      const platform = currentPlatform();
      const canvas = doc.createElement('canvas');
      canvas.width = platform.width;
      canvas.height = platform.height;
      try {
        renderToCanvas(canvas);
        return await canvasToBlob(canvas, { type: 'image/png' });
      } finally {
        releaseCanvas(canvas);
      }
    }

    const actions = createPreviewActions({
      onDownload: async () => {
        if (exportBusy) return;
        const check = validatePostState(state());
        if (!check.ok) {
          notify({ type: 'info', title: 'Post needs a little more', message: check.issues[0].message });
          return;
        }
        exportBusy = true;
        try {
          exportStatus.set('working', 'Rendering post…');
          const blob = await createBlob();
          await deliverImageDownload({
            blob,
            filename: exportFilename(TOOL_ID, state().platform, 'png'),
            notify,
            status: exportStatus,
          });
        } catch (error) {
          exportStatus.set('error', 'Export failed.');
          notify({ type: 'error', title: 'Export failed', message: error?.message || 'The post image could not be created.' });
        } finally {
          exportBusy = false;
        }
      },
      onShare: async () => {
        if (exportBusy) return;
        const check = validatePostState(state());
        if (!check.ok) {
          notify({ type: 'info', title: 'Post needs a little more', message: check.issues[0].message });
          return;
        }
        exportBusy = true;
        try {
          exportStatus.set('working', 'Rendering post…');
          const blob = await createBlob();
          await deliverImageShare({
            blob,
            filename: exportFilename(TOOL_ID, state().platform, 'png'),
            title: `${state().name || 'Mock post'} · ${currentPlatform().label} mock post`,
            text: state().text || 'A mock social post made with Vireo Studio.',
            notify,
            status: exportStatus,
          });
        } catch (error) {
          exportStatus.set('error', 'Share failed.');
          notify({ type: 'error', title: 'Share failed', message: error?.message || 'The post image could not be created for sharing.' });
        } finally {
          exportBusy = false;
        }
      },
      onReset: async () => {
        const confirmed = await context.confirm({
          title: 'Reset Social Post Studio?',
          description: 'This clears your saved post, photo and stats from this studio. The photo in local storage is removed too.',
          confirmLabel: 'Reset studio',
          cancelLabel: 'Keep my post',
          danger: true,
        });
        if (!confirmed || signal.aborted) return;
        const previousId = state().imageId;
        if (imageHandle) imageHandle.close();
        imageHandle = null;
        photoNotice = '';
        const fresh = normalizePostState({}, baseDefaults);
        session.update(fresh);
        session.scheduleCurrent();
        await session.flush();
        if (previousId) void drafts.deleteMedia(previousId).catch(() => {});
        syncUi(true);
        updatePhotoUi();
        scheduleDraw();
      },
    });

    const copyBtn = h('button', { id: 'post-copy', class: 'btn btn--primary', type: 'button' },
      icon('copy', { size: 18 }), 'Copy caption');
    actions.element.prepend(copyBtn);

    const previewPanel = h('section', { class: 'preview-panel', attrs: { 'aria-label': 'Post preview' } },
      frame.stage, meta, actions.element, exportStatus.element);

    const controls = h('section', { class: 'control-panel', attrs: { 'aria-label': 'Post controls' } });
    controls.append(h('div', { class: 'control-panel__head' },
      h('div', null,
        h('h2', { class: 'control-panel__title', text: 'Post controls' }),
        h('p', { class: 'control-panel__hint', text: 'Edit any field. The preview and export use the same layout.' }))));
    controls.append(session.saveUi.element);

    const platformGroup = chipGroup({
      label: 'Platform',
      value: state().platform,
      options: POST_PLATFORMS.map((platform) => ({ id: platform.id, label: platform.label })),
      signal,
      onChange: (id) => {
        setState({ platform: id });
        frame.setMaxWidth(currentDims().fitWidth);
        scheduleDraw();
      },
    });
    controls.append(h('div', { class: 'field' },
      h('span', { class: 'field__label', attrs: { 'aria-hidden': 'true' }, text: 'Platform' }),
      h('div', { id: 'post-platforms' }, platformGroup.element)));

    const themeGroup = chipGroup({
      label: 'Feed theme',
      value: state().theme,
      options: POST_THEMES.map((theme) => ({ id: theme.id, label: theme.label })),
      signal,
      onChange: (id) => setState({ theme: id }),
    });
    controls.append(h('div', { class: 'field' },
      h('span', { class: 'field__label', attrs: { 'aria-hidden': 'true' }, text: 'Feed theme' }),
      h('div', { id: 'post-themes' }, themeGroup.element)));

    // Photo upload well
    const photoInput = h('input', {
      id: 'post-photo-input',
      type: 'file',
      class: 'file-picker__input',
      accept: ALLOWED_IMAGE_TYPES.join(','),
      attrs: { 'aria-describedby': 'post-photo-meta' },
    });
    const photoLabelText = h('span', { text: 'Choose photo' });
    const photoLabel = h('label', { class: 'btn btn--ghost btn--small file-picker__label', htmlFor: 'post-photo-input' },
      icon('upload', { size: 16 }), photoLabelText);
    const removePhotoBtn = h('button', { id: 'post-photo-remove', class: 'btn btn--quiet btn--small', type: 'button', hidden: true },
      icon('trash', { size: 16 }), 'Remove photo');
    const photoMeta = h('p', { class: 'upload-well__meta', id: 'post-photo-meta' });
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
        photoMeta.textContent = `${state().imageName || 'Photo'} · ${imageHandle.width}×${imageHandle.height} px. Stored on this device.`;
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
        setState({ imageId: newId, imageName: file.name || 'Photo' }, { silent: true });
        updatePhotoUi();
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
      setState({ imageId: null, imageName: '' }, { silent: true });
      updatePhotoUi();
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

    const nameField = textField({
      id: 'post-name',
      label: 'Display name',
      value: state().name,
      placeholder: 'Your name or brand',
      maxLength: MAX_NAME,
      signal,
      onInput: (value) => {
        if (state().name === value) return;
        setState({ name: value });
      },
    });
    controls.append(nameField.element);

    const handleField = textField({
      id: 'post-handle',
      label: 'Handle',
      value: state().handle,
      placeholder: '@yourhandle',
      maxLength: MAX_HANDLE,
      optional: true,
      signal,
      onInput: (value) => {
        if (state().handle === value) return;
        setState({ handle: value });
      },
    });
    controls.append(handleField.element);

    const captionField = textField({
      id: 'post-text',
      label: 'Caption',
      value: state().text,
      placeholder: 'Write the post text…',
      multiline: true,
      rows: 4,
      maxLength: MAX_CAPTION,
      hint: `Up to ${MAX_CAPTION} characters. Long captions wrap and end with an ellipsis.`,
      signal,
      onInput: (value) => {
        if (state().text === value) return;
        setState({ text: value });
      },
    });
    controls.append(captionField.element);

    const timestampField = textField({
      id: 'post-timestamp',
      label: 'Time label',
      value: state().timestamp,
      placeholder: '2h',
      maxLength: MAX_TIMESTAMP,
      optional: true,
      signal,
      onInput: (value) => {
        if (state().timestamp === value) return;
        setState({ timestamp: value });
      },
    });
    controls.append(timestampField.element);

    const statFields = [
      ['likes', 'Likes / reactions', '12.4K', MAX_STAT],
      ['comments', 'Comments / replies', '318', MAX_STAT],
      ['reposts', 'Reposts / shares', '96', MAX_STAT],
    ].map(([key, label, placeholder, maxLength]) => {
      const field = textField({
        id: `post-${key}`,
        label,
        value: state()[key],
        placeholder,
        maxLength,
        optional: true,
        signal,
        onInput: (value) => {
          if (state()[key] === value) return;
          setState({ [key]: value });
        },
      });
      return { key, field };
    });
    controls.append(h('div', { class: 'field-grid field-grid--three' }, statFields.map((item) => item.field.element)));

    const verifiedSwitch = switchControl({
      id: 'post-verified',
      label: 'Verified badge',
      description: 'Shows a check badge next to the display name.',
      checked: state().verified,
      signal,
      onChange: (checked) => setState({ verified: checked }),
    });
    controls.append(verifiedSwitch.element);

    const creditSwitch = switchControl({
      id: 'post-credit',
      label: 'Credit tag on export',
      description: 'Adds a small “Made with Vireo Studio” tag to the image.',
      checked: state().credit,
      signal,
      onChange: (checked) => setState({ credit: checked }),
    });
    controls.append(creditSwitch.element);
    controls.append(h('p', { class: 'studio-footnote' },
      'Mock posts are for parody, proposals and design drafts. Do not use them to impersonate real people or brands or to mislead anyone.'));

    layout.append(previewPanel, controls);
    page.append(layout);

    let drawFrame = null;
    let drawFailed = false;

    function updateMeta() {
      const platform = currentPlatform();
      const el = meta.querySelector('#post-meta');
      if (el) el.textContent = `${platform.label} mock · ${platform.width} × ${platform.height} px`;
    }

    function syncUi(forceText = false) {
      const current = state();
      if (forceText) {
        if (nameField.input.value !== current.name) nameField.input.value = current.name;
        if (handleField.input.value !== current.handle) handleField.input.value = current.handle;
        if (captionField.input.value !== current.text) captionField.input.value = current.text;
        if (timestampField.input.value !== current.timestamp) timestampField.input.value = current.timestamp;
        for (const item of statFields) {
          if (item.field.input.value !== current[item.key]) item.field.input.value = current[item.key];
        }
      }
      platformGroup.setValue(current.platform);
      themeGroup.setValue(current.theme);
      verifiedSwitch.setChecked(current.verified);
      creditSwitch.setChecked(current.credit);
      frame.setMaxWidth(currentDims().fitWidth);
      updateMeta();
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
        const platform = currentPlatform();
        paintPreview({
          frame,
          logicalWidth: platform.width,
          logicalHeight: platform.height,
          win,
          lowPerformance: settings.get().lowPerformance === true,
          render: (ctx, W, H) => renderPost(ctx, W, H, state(), imageHandle?.source ?? null),
        });
      } catch {
        if (!drawFailed) {
          drawFailed = true;
          notify({ type: 'error', title: 'Preview unavailable', message: 'This browser could not draw the preview. Export may not work here.' });
        }
      }
    }

    function setState(patch, { silent = false } = {}) {
      const current = state();
      const next = normalizePostState({ ...current, ...patch }, baseDefaults);
      if (JSON.stringify(next) === JSON.stringify(current)) return;
      session.update(next);
      if (!silent) syncUi();
      scheduleDraw();
    }

    let copyBusy = false;
    copyBtn.addEventListener('click', async () => {
      if (copyBusy) return;
      const caption = state().text.trim();
      if (!caption) {
        notify({ type: 'info', title: 'Caption is empty', message: 'Write a caption before copying.' });
        return;
      }
      copyBusy = true;
      try {
        await copyWithFallback(caption, {
          notify,
          copyFallback,
          title: 'Copy your post caption',
          successMessage: 'Caption copied to clipboard.',
        });
      } finally {
        copyBusy = false;
      }
    }, { signal });

    function onSettingsChange() {
      drawPreview();
    }
    settings.addEventListener('change', onSettingsChange, { signal: lifecycle.signal });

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

    notifyDraftLoadError(session.loadError, notify, 'Your saved post draft could not be loaded. Starting fresh.');
    if (photoNotice) {
      notify({ type: 'info', title: 'Saved photo not loaded', message: photoNotice });
    }

    const instance = {
      serialize() {
        return { state: { ...state() } };
      },
      restore(payload) {
        const raw = payload && typeof payload === 'object' && payload.state && typeof payload.state === 'object' ? payload.state : payload;
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
        const next = normalizePostState(raw, baseDefaults);
        if (next.imageId !== state().imageId) {
          if (imageHandle) imageHandle.close();
          imageHandle = null;
          photoNotice = '';
        }
        session.update(next);
        syncUi(true);
        updatePhotoUi();
        scheduleDraw();
        if (next.imageId && !imageHandle) {
          void loadSavedPhoto().then(() => {
            if (signal.aborted) return;
            updatePhotoUi();
            scheduleDraw();
          });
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
        if (resizeObserver) resizeObserver.disconnect();
        resizeObserver = null;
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
    const instance = await buildPost(context);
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
