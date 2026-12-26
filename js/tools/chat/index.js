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
  CHAT_THEMES,
  DEFAULT_STATE,
  MAX_CONTACT,
  MAX_MESSAGES,
  MAX_MESSAGE_TEXT,
  MAX_STATUS,
  MAX_TIME,
  TOOL_ID,
  addMessage,
  buildChatTranscript,
  moveMessage,
  normalizeChatState,
  removeMessage,
  updateMessage,
  validateChatState,
} from './state.js';
import { CHAT_FIT_WIDTH, CHAT_HEIGHT, CHAT_WIDTH, renderChat } from './render.js';

let active = null;

function buildChat(context) {
  const { root, tool, signal, settings, notify, copyFallback, drafts, document: doc = globalThis.document, window: win = globalThis.window } = context;
  const baseDefaults = { ...DEFAULT_STATE, credit: settings.get().creditTag === true, messages: DEFAULT_STATE.messages.map((m) => ({ ...m })) };
  const lifecycle = new AbortController();

  return (async () => {
    const session = await createDraftSession(context, {
      defaults: baseDefaults,
      sanitize: (raw, base) => normalizeChatState(raw, base),
      debounceMs: 450,
    });
    const state = () => session.state;

    let wallpaperHandle = null;
    let wallpaperNotice = '';
    let wallpaperBusy = false;

    async function loadSavedWallpaper() {
      const id = state().wallpaperId;
      if (!id) return;
      try {
        const blob = await drafts.getMedia(id);
        if (!blob) {
          wallpaperNotice = 'Your saved chat wallpaper could not be found. Pick it again to continue.';
        } else {
          wallpaperHandle = await decodeImageBlob(blob, { document: doc });
          if (signal.aborted) {
            wallpaperHandle.close();
            wallpaperHandle = null;
            return;
          }
        }
      } catch {
        wallpaperNotice = 'Your saved chat wallpaper could not be opened. Pick it again to continue.';
      }
      if (!wallpaperHandle && state().wallpaperId) {
        session.update(normalizeChatState({ ...state(), wallpaperId: null, wallpaperName: '' }, baseDefaults));
        session.scheduleCurrent();
      }
    }
    if (state().wallpaperId) await loadSavedWallpaper();

    const page = h('div', { class: 'page studio-page chat-page', dataset: { tool: tool.id } });
    page.append(studioHeader({ tool, lead: 'Write a short chat scene, reorder the bubbles and export a realistic chat screenshot. Your contact name, theme and optional wallpaper make it yours.' }));

    const layout = h('div', { class: 'studio-layout' });
    const frame = createCanvasFrame({ maxWidth: CHAT_FIT_WIDTH, ariaLabel: 'Chat meme preview' });
    const meta = h('div', { class: 'canvas-meta' },
      h('span', { id: 'chat-meta' }),
      h('span', { text: 'PNG export' }));
    const exportStatus = createExportStatus();
    let exportBusy = false;

    function renderToCanvas(canvas) {
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas is not available in this browser.');
      renderChat(ctx, CHAT_WIDTH, CHAT_HEIGHT, state(), wallpaperHandle?.source ?? null);
    }

    async function createBlob() {
      const canvas = doc.createElement('canvas');
      canvas.width = CHAT_WIDTH;
      canvas.height = CHAT_HEIGHT;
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
        const check = validateChatState(state());
        if (!check.ok) {
          notify({ type: 'info', title: 'Chat needs a little more', message: check.issues[0].message });
          return;
        }
        exportBusy = true;
        try {
          exportStatus.set('working', 'Rendering chat…');
          const blob = await createBlob();
          await deliverImageDownload({
            blob,
            filename: exportFilename(TOOL_ID, state().theme, 'png'),
            notify,
            status: exportStatus,
          });
        } catch (error) {
          exportStatus.set('error', 'Export failed.');
          notify({ type: 'error', title: 'Export failed', message: error?.message || 'The chat image could not be created.' });
        } finally {
          exportBusy = false;
        }
      },
      onShare: async () => {
        if (exportBusy) return;
        const check = validateChatState(state());
        if (!check.ok) {
          notify({ type: 'info', title: 'Chat needs a little more', message: check.issues[0].message });
          return;
        }
        exportBusy = true;
        try {
          exportStatus.set('working', 'Rendering chat…');
          const blob = await createBlob();
          await deliverImageShare({
            blob,
            filename: exportFilename(TOOL_ID, state().theme, 'png'),
            title: `Chat with ${state().contactName || 'Contact'}`,
            text: buildChatTranscript(state()),
            notify,
            status: exportStatus,
          });
        } catch (error) {
          exportStatus.set('error', 'Share failed.');
          notify({ type: 'error', title: 'Share failed', message: error?.message || 'The chat image could not be created for sharing.' });
        } finally {
          exportBusy = false;
        }
      },
      onReset: async () => {
        const confirmed = await context.confirm({
          title: 'Reset Chat Meme Studio?',
          description: 'This clears your contact, messages, theme and wallpaper from this studio. The saved wallpaper in local storage is removed too.',
          confirmLabel: 'Reset studio',
          cancelLabel: 'Keep my chat',
          danger: true,
        });
        if (!confirmed || signal.aborted) return;
        const previousId = state().wallpaperId;
        if (wallpaperHandle) wallpaperHandle.close();
        wallpaperHandle = null;
        wallpaperNotice = '';
        const fresh = normalizeChatState({}, baseDefaults);
        session.update(fresh);
        session.scheduleCurrent();
        await session.flush();
        if (previousId) void drafts.deleteMedia(previousId).catch(() => {});
        syncUi(true);
        rebuildMessages();
        updateWallpaperUi();
        scheduleDraw();
      },
    });

    const copyBtn = h('button', { id: 'chat-copy', class: 'btn btn--primary', type: 'button' },
      icon('copy', { size: 18 }), 'Copy transcript');
    actions.element.prepend(copyBtn);

    const previewPanel = h('section', { class: 'preview-panel', attrs: { 'aria-label': 'Chat preview' } },
      frame.stage, meta, actions.element, exportStatus.element);

    const controls = h('section', { class: 'control-panel', attrs: { 'aria-label': 'Chat controls' } });
    controls.append(h('div', { class: 'control-panel__head' },
      h('div', null,
        h('h2', { class: 'control-panel__title', text: 'Chat controls' }),
        h('p', { class: 'control-panel__hint', text: 'Write messages, set who sent each one and put them in order.' }))));
    controls.append(session.saveUi.element);

    const contactField = textField({
      id: 'chat-contact',
      label: 'Contact name',
      value: state().contactName,
      placeholder: 'Sam',
      maxLength: MAX_CONTACT,
      signal,
      onInput: (value) => {
        if (state().contactName === value) return;
        setState({ contactName: value });
      },
    });
    const statusField = textField({
      id: 'chat-status',
      label: 'Contact status',
      value: state().contactStatus,
      placeholder: 'online',
      maxLength: MAX_STATUS,
      optional: true,
      signal,
      onInput: (value) => {
        if (state().contactStatus === value) return;
        setState({ contactStatus: value });
      },
    });
    controls.append(h('div', { class: 'field-grid field-grid--two' }, contactField.element, statusField.element));

    const themeGroup = chipGroup({
      label: 'Chat theme',
      value: state().theme,
      options: CHAT_THEMES.map((theme) => ({ id: theme.id, label: theme.label })),
      signal,
      onChange: (id) => setState({ theme: id }),
    });
    controls.append(h('div', { class: 'field' },
      h('span', { class: 'field__label', attrs: { 'aria-hidden': 'true' }, text: 'Chat theme' }),
      h('div', { id: 'chat-themes' }, themeGroup.element)));

    const typingSwitch = switchControl({
      id: 'chat-typing',
      label: 'Show typing indicator',
      description: 'Adds a small typing bubble after the last message.',
      checked: state().typing,
      signal,
      onChange: (checked) => setState({ typing: checked }),
    });
    controls.append(typingSwitch.element);

    // Wallpaper upload
    const wallpaperInput = h('input', {
      id: 'chat-wallpaper-input',
      type: 'file',
      class: 'file-picker__input',
      accept: ALLOWED_IMAGE_TYPES.join(','),
      attrs: { 'aria-describedby': 'chat-wallpaper-meta' },
    });
    const wallpaperLabelText = h('span', { text: 'Choose wallpaper' });
    const wallpaperLabel = h('label', { class: 'btn btn--ghost btn--small file-picker__label', htmlFor: 'chat-wallpaper-input' },
      icon('upload', { size: 16 }), wallpaperLabelText);
    const removeWallpaperBtn = h('button', { id: 'chat-wallpaper-remove', class: 'btn btn--quiet btn--small', type: 'button', hidden: true },
      icon('trash', { size: 16 }), 'Remove wallpaper');
    const wallpaperMeta = h('p', { class: 'upload-well__meta', id: 'chat-wallpaper-meta' });
    const wallpaperWell = h('div', { class: 'upload-well' },
      h('div', { class: 'upload-well__row' },
        h('span', { class: 'file-picker' }, wallpaperInput, wallpaperLabel),
        removeWallpaperBtn),
      wallpaperMeta);

    function setWallpaperBusy(busy) {
      wallpaperBusy = busy;
      wallpaperInput.disabled = busy;
      wallpaperLabelText.textContent = busy ? 'Reading wallpaper…' : 'Choose wallpaper';
    }

    function updateWallpaperUi() {
      if (wallpaperHandle) {
        wallpaperMeta.textContent = `${state().wallpaperName || 'Wallpaper'} · ${wallpaperHandle.width}×${wallpaperHandle.height} px. Stored on this device.`;
      } else {
        wallpaperMeta.textContent = wallpaperNotice || 'Optional. JPG, PNG, WebP or GIF up to 12 MB. The wallpaper stays on this device.';
      }
      removeWallpaperBtn.hidden = !wallpaperHandle;
    }

    async function handleWallpaperFile(file) {
      if (!file || wallpaperBusy) return;
      const check = validateImageFile(file);
      if (!check.ok) {
        notify({ type: 'error', title: 'Wallpaper not added', message: check.message });
        return;
      }
      setWallpaperBusy(true);
      let decoded = null;
      try {
        decoded = await decodeImageBlob(file, { document: doc });
        const dimensionCheck = validateImageDimensions(decoded.width, decoded.height);
        if (!dimensionCheck.ok) {
          decoded.close();
          decoded = null;
          notify({ type: 'error', title: 'Wallpaper not added', message: dimensionCheck.message });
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
            title: 'Wallpaper not stored',
            message: error?.code === 'quota'
              ? 'Local storage is full. The wallpaper was not added. Remove old drafts or use a smaller image.'
              : 'This browser could not store the wallpaper. The wallpaper was not added.',
          });
          return;
        }
        if (signal.aborted) {
          decoded.close();
          decoded = null;
          void drafts.deleteMedia(newId).catch(() => {});
          return;
        }
        const previousId = state().wallpaperId;
        const previousHandle = wallpaperHandle;
        wallpaperHandle = decoded;
        decoded = null;
        wallpaperNotice = '';
        setState({ wallpaperId: newId, wallpaperName: file.name || 'Wallpaper' }, { silent: true });
        updateWallpaperUi();
        scheduleDraw();
        session.scheduleCurrent();
        const saved = await session.flush();
        if (previousHandle) previousHandle.close();
        if (saved && previousId) void drafts.deleteMedia(previousId).catch(() => {});
      } catch (error) {
        if (decoded) decoded.close();
        notify({
          type: 'error',
          title: 'Wallpaper not added',
          message: error?.message || 'The image could not be read. Try another file.',
        });
      } finally {
        setWallpaperBusy(false);
        updateWallpaperUi();
      }
    }

    async function removeWallpaper() {
      if (wallpaperBusy || !wallpaperHandle) return;
      const previousId = state().wallpaperId;
      const previousHandle = wallpaperHandle;
      wallpaperHandle = null;
      wallpaperNotice = '';
      setState({ wallpaperId: null, wallpaperName: '' }, { silent: true });
      updateWallpaperUi();
      scheduleDraw();
      session.scheduleCurrent();
      const saved = await session.flush();
      previousHandle.close();
      if (saved && previousId) void drafts.deleteMedia(previousId).catch(() => {});
    }

    wallpaperInput.addEventListener('change', () => {
      const file = wallpaperInput.files && wallpaperInput.files[0];
      wallpaperInput.value = '';
      if (file) void handleWallpaperFile(file);
    }, { signal });
    removeWallpaperBtn.addEventListener('click', () => { void removeWallpaper(); }, { signal });
    updateWallpaperUi();
    controls.append(wallpaperWell);

    // Message list
    controls.append(h('div', { class: 'chat-messages-head' },
      h('h3', { class: 'control-panel__subtitle', text: 'Messages' }),
      h('span', { class: 'field__hint', id: 'chat-message-count' })));
    const messagesContainer = h('div', { class: 'chat-messages', id: 'chat-messages' });
    const addBtn = h('button', { id: 'chat-add', class: 'btn btn--ghost btn--small', type: 'button' },
      icon('plus', { size: 16 }), 'Add message');
    controls.append(messagesContainer, addBtn);

    function updateCounts() {
      const count = state().messages.length;
      const counter = controls.querySelector('#chat-message-count');
      if (counter) counter.textContent = `${count} of ${MAX_MESSAGES} message${count === 1 ? '' : 's'}`;
      addBtn.disabled = count >= MAX_MESSAGES;
    }

    function rebuildMessages(focusTarget = null) {
      const messages = state().messages;
      const rows = messages.map((message, index) => {
        const senderId = `chat-msg-${index}-sender`;
        const textId = `chat-msg-${index}-text`;
        const timeId = `chat-msg-${index}-time`;
        const senderSelect = h('select', { class: 'select', id: senderId, dataset: { field: 'sender' } },
          h('option', { value: 'them', text: state().contactName.trim() || 'Them' }),
          h('option', { value: 'me', text: 'Me' }));
        senderSelect.value = message.sender;
        const textArea = h('textarea', {
          class: 'textarea',
          id: textId,
          rows: 2,
          maxLength: MAX_MESSAGE_TEXT,
          placeholder: 'Message text',
          dataset: { field: 'text' },
          attrs: { 'aria-label': `Message ${index + 1} text` },
        });
        textArea.value = message.text;
        const timeInput = h('input', {
          class: 'input',
          id: timeId,
          type: 'text',
          maxLength: MAX_TIME,
          placeholder: '9:41 PM',
          dataset: { field: 'time' },
          attrs: { 'aria-label': `Message ${index + 1} time`, autocomplete: 'off' },
        });
        timeInput.value = message.time;
        return h('div', { class: 'chat-message-editor', dataset: { index: String(index), messageId: message.id } },
          h('div', { class: 'chat-message-editor__head' },
            h('span', { class: 'chat-message-editor__label', text: `Message ${index + 1}` }),
            h('div', { class: 'chat-message-editor__tools' },
              h('button', {
                class: 'btn btn--quiet btn--small', type: 'button', text: '↑', disabled: index === 0,
                dataset: { action: 'up' }, attrs: { 'aria-label': `Move message ${index + 1} up`, title: 'Move up' },
              }),
              h('button', {
                class: 'btn btn--quiet btn--small', type: 'button', text: '↓', disabled: index === messages.length - 1,
                dataset: { action: 'down' }, attrs: { 'aria-label': `Move message ${index + 1} down`, title: 'Move down' },
              }),
              h('button', {
                class: 'btn btn--quiet btn--small', type: 'button', disabled: messages.length <= 1,
                dataset: { action: 'delete' }, attrs: { 'aria-label': `Delete message ${index + 1}`, title: 'Delete message' },
              }, icon('trash', { size: 15 })))),
          h('div', { class: 'field-grid field-grid--sender' },
            h('div', { class: 'field' },
              h('label', { class: 'field__label', htmlFor: senderId, text: 'Sender' }),
              h('div', { class: 'select-wrap' }, senderSelect)),
            h('div', { class: 'field' },
              h('label', { class: 'field__label', htmlFor: timeId, text: 'Time' }),
              timeInput)),
          h('div', { class: 'field' },
            h('label', { class: 'field__label', htmlFor: textId, text: 'Text' }),
            textArea));
      });
      messagesContainer.replaceChildren(...rows);
      updateCounts();
      if (focusTarget) {
        const target = messagesContainer.querySelector(focusTarget.selector);
        if (target && typeof target.focus === 'function') target.focus();
      }
    }

    messagesContainer.addEventListener('click', (event) => {
      const button = event.target.closest?.('button[data-action]');
      if (!button || button.disabled) return;
      const row = button.closest('[data-index]');
      if (!row) return;
      const index = Number(row.dataset.index);
      const action = button.dataset.action;
      const current = state();
      if (action === 'up' || action === 'down') {
        const direction = action === 'up' ? -1 : 1;
        const nextMessages = moveMessage(current.messages, index, direction);
        setState({ messages: nextMessages });
        rebuildMessages({ selector: `[data-index="${index + direction}"] [data-action="${action}"]` });
      } else if (action === 'delete') {
        const nextMessages = removeMessage(current.messages, index);
        if (nextMessages.length === current.messages.length) return;
        setState({ messages: nextMessages });
        rebuildMessages({ selector: '#chat-add' });
      }
    }, { signal });

    function handleMessageField(event) {
      const target = event.target;
      if (!target || !target.dataset || !target.dataset.field) return;
      const row = target.closest('[data-index]');
      if (!row) return;
      const index = Number(row.dataset.index);
      const field = target.dataset.field;
      const current = state();
      const nextMessages = updateMessage(current.messages, index, { [field]: target.value });
      setState({ messages: nextMessages }, { silentMessages: true });
    }
    messagesContainer.addEventListener('input', handleMessageField, { signal });
    messagesContainer.addEventListener('change', (event) => {
      if (event.target?.dataset?.field === 'sender') handleMessageField(event);
    }, { signal });

    addBtn.addEventListener('click', () => {
      const current = state();
      if (current.messages.length >= MAX_MESSAGES) return;
      const lastSender = current.messages[current.messages.length - 1]?.sender;
      const nextMessages = addMessage(current.messages, {
        sender: lastSender === 'them' ? 'me' : 'them',
        text: 'New message',
        time: '',
      });
      setState({ messages: nextMessages });
      const newIndex = nextMessages.length - 1;
      rebuildMessages({ selector: `[data-index="${newIndex}"] textarea` });
    }, { signal });

    const creditSwitch = switchControl({
      id: 'chat-credit',
      label: 'Credit tag on export',
      description: 'Adds a small “Made with Vireo Studio” tag to the chat image.',
      checked: state().credit,
      signal,
      onChange: (checked) => setState({ credit: checked }),
    });
    controls.append(creditSwitch.element);
    controls.append(h('p', { class: 'studio-footnote', text: 'Fake chat screenshots are for jokes, stories and design drafts. Do not use them to trick, harass or mislead anyone.' }));

    layout.append(previewPanel, controls);
    page.append(layout);

    let drawFrame = null;
    let drawFailed = false;

    function updateMeta() {
      const el = meta.querySelector('#chat-meta');
      if (el) {
        const count = state().messages.length;
        el.textContent = `${CHAT_WIDTH} × ${CHAT_HEIGHT} px · ${count} message${count === 1 ? '' : 's'}`;
      }
    }

    function syncUi(forceText = false) {
      const current = state();
      if (forceText && contactField.input.value !== current.contactName) contactField.input.value = current.contactName;
      if (forceText && statusField.input.value !== current.contactStatus) statusField.input.value = current.contactStatus;
      themeGroup.setValue(current.theme);
      typingSwitch.setChecked(current.typing);
      creditSwitch.setChecked(current.credit);
      updateMeta();
    }

    function scheduleDraw() {
      updateMeta();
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
          logicalWidth: CHAT_WIDTH,
          logicalHeight: CHAT_HEIGHT,
          win,
          lowPerformance: settings.get().lowPerformance === true,
          render: (ctx, W, H) => renderChat(ctx, W, H, state(), wallpaperHandle?.source ?? null),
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
      const next = normalizeChatState({ ...current, ...patch }, baseDefaults);
      if (JSON.stringify(next) === JSON.stringify(current)) return;
      session.update(next);
      if (!silent) syncUi();
      updateCounts();
      scheduleDraw();
    }

    let copyBusy = false;
    copyBtn.addEventListener('click', async () => {
      if (copyBusy) return;
      const check = validateChatState(state());
      if (!check.ok) {
        notify({ type: 'info', title: 'Chat needs a little more', message: check.issues[0].message });
        return;
      }
      copyBusy = true;
      try {
        await copyWithFallback(buildChatTranscript(state()), {
          notify,
          copyFallback,
          title: 'Copy your chat transcript',
          successMessage: 'Chat transcript copied to clipboard.',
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
    rebuildMessages();
    scheduleDraw();

    let resizeObserver = null;
    if (typeof win?.ResizeObserver === 'function') {
      resizeObserver = new win.ResizeObserver(() => scheduleDraw());
      resizeObserver.observe(frame.fit);
    } else if (typeof win?.addEventListener === 'function') {
      win.addEventListener('resize', scheduleDraw, { signal: lifecycle.signal, passive: true });
    }

    notifyDraftLoadError(session.loadError, notify, 'Your saved chat draft could not be loaded. Starting fresh.');
    if (wallpaperNotice) {
      notify({ type: 'info', title: 'Saved wallpaper not loaded', message: wallpaperNotice });
    }

    const instance = {
      serialize() {
        return { state: normalizeChatState(state(), baseDefaults) };
      },
      restore(payload) {
        const raw = payload && typeof payload === 'object' && payload.state && typeof payload.state === 'object' ? payload.state : payload;
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
        const next = normalizeChatState(raw, baseDefaults);
        if (next.wallpaperId !== state().wallpaperId) {
          if (wallpaperHandle) wallpaperHandle.close();
          wallpaperHandle = null;
          wallpaperNotice = '';
        }
        session.update(next);
        syncUi(true);
        rebuildMessages();
        updateWallpaperUi();
        scheduleDraw();
        if (next.wallpaperId && !wallpaperHandle) {
          void loadSavedWallpaper().then(() => {
            if (signal.aborted) return;
            updateWallpaperUi();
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
        if (wallpaperHandle) {
          wallpaperHandle.close();
          wallpaperHandle = null;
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
    const instance = await buildChat(context);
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
