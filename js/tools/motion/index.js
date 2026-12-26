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
import {
  canvasToBlob,
  exportFilename,
  extensionForMime,
  negotiateVideoMime,
} from '../../utils/export.js';
import { decodeImageBlob, makeMediaId } from '../../utils/media.js';
import {
  CAPTION_POSITIONS,
  DEFAULT_STATE,
  KEY_COLORS,
  MAX_CAPTION,
  MAX_RECORDING_MS,
  MAX_TOLERANCE,
  MIN_TOLERANCE,
  MOTION_ACCEPT,
  MOTION_BACKGROUNDS,
  TOOL_ID,
  formatClock,
  getBackgroundPreset,
  getKeyColor,
  normalizeMotionState,
  validateMotionDimensions,
  validateMotionFile,
  validateMotionState,
} from './state.js';
import {
  MOTION_PROCESS_MAX_EDGE,
  MOTION_PROCESS_MAX_EDGE_LOW,
  drawMotionBackdrop,
  motionDimensions,
  motionProcessingSize,
  renderMotion,
} from './render.js';

let active = null;

function buildMotion(context) {
  const { root, tool, signal, settings, notify, drafts, document: doc = globalThis.document, window: win = globalThis.window } = context;
  const baseDefaults = { ...DEFAULT_STATE, credit: settings.get().creditTag === true };
  const lifecycle = new AbortController();
  const pixelClient = createPixelClient();

  return (async () => {
    const session = await createDraftSession(context, {
      defaults: baseDefaults,
      sanitize: (raw, base) => normalizeMotionState(raw, base),
      debounceMs: 450,
    });
    const state = () => session.state;

    // ---------- Module state ----------
    let destroyed = false;
    let drawFrame = null;
    let loopRunning = false;
    let loopFrameId = null;
    let frameErrorShown = false;

    let video = null;
    let imageHandle = null;
    let objectUrl = null;
    let videoAbort = null;
    let sourceReady = false;
    let sourceWidth = 0;
    let sourceHeight = 0;
    let sourceNotice = '';
    let sourceBusy = false;

    let workCanvas = null;
    let workCtx = null;
    let bgCanvas = null;
    let backgroundBuffer = null;
    let backgroundKey = '';
    let chromaToken = 0;

    let recording = false;
    let stopping = false;
    let recorder = null;
    let recordSignal = null;
    let recordingStream = null;
    let recordingTimer = null;
    let chunks = [];
    let lastRecording = null;
    let exportBusy = false;

    function isAborted() {
      return signal.aborted || lifecycle.signal.aborted || destroyed;
    }

    // ---------- Page skeleton ----------
    const page = h('div', { class: 'page studio-page motion-page', dataset: { tool: tool.id } });
    page.append(studioHeader({ tool, lead: 'Add a caption to a video or GIF, optionally replace a green screen, record a silent clip, or export a PNG still. GIFs are used as a still first frame.' }));

    const layout = h('div', { class: 'studio-layout' });
    const frame = createCanvasFrame({ maxWidth: 500, ariaLabel: 'Video caption preview' });
    frame.canvas.classList.add('motion-preview-canvas');
    const videoHost = h('div', { class: 'motion-video-host visually-hidden' });

    const meta = h('div', { class: 'canvas-meta' },
      h('span', { id: 'motion-meta' }),
      h('span', { id: 'motion-pixel-meta' }));
    const processing = h('p', { class: 'field__hint', id: 'motion-processing', attrs: { role: 'status', 'aria-live': 'polite' } });
    const exportStatus = createExportStatus();
    exportStatus.element.id = 'motion-export-status';
    const recordingStatus = h('p', { class: 'field__hint motion-recording-status', id: 'motion-recording-status', attrs: { role: 'status', 'aria-live': 'polite' } });

    // Playback controls
    const playBtn = h('button', { id: 'motion-play', class: 'btn btn--ghost btn--small', type: 'button', disabled: true, text: '▶ Play', attrs: { 'aria-label': 'Play preview' } });
    const timeSlider = h('input', {
      id: 'motion-time',
      class: 'range motion-time',
      type: 'range',
      min: 0,
      max: 0,
      step: 0.01,
      value: 0,
      disabled: true,
      attrs: { 'aria-label': 'Video position' },
    });
    const timeLabel = h('span', { class: 'motion-time-label', id: 'motion-time-label', text: '0:00 / 0:00' });
    const playbackBar = h('div', { class: 'motion-playback' }, playBtn, timeSlider, timeLabel);
    const playbackNote = h('p', { class: 'studio-footnote', text: 'Preview is muted. Recorded clips have no audio track.' });

    // Recording controls
    const recordBtn = h('button', { id: 'motion-record', class: 'btn btn--primary btn--small', type: 'button', disabled: true, text: '● Start silent recording' });
    const recordingFormat = h('p', { class: 'field__hint', id: 'motion-recording-format' });
    const recordRow = h('div', { class: 'motion-record-row' }, recordBtn);
    const recordingHint = h('p', { class: 'studio-footnote', text: 'Recording captures the preview canvas only. It never records audio from the clip or your microphone. A 30 second safety limit applies.' });

    // Recorded result panel
    const resultMeta = h('p', { class: 'field__hint', id: 'motion-result-meta' });
    const downloadVideoBtn = h('button', { id: 'motion-download-video', class: 'btn btn--ghost btn--small', type: 'button' }, icon('download', { size: 16 }), 'Download video');
    const shareVideoBtn = h('button', { id: 'motion-share-video', class: 'btn btn--ghost btn--small', type: 'button' }, icon('share', { size: 16 }), 'Share video');
    const resultPanel = h('div', { class: 'motion-result', id: 'motion-result', hidden: true },
      h('h3', { class: 'control-panel__subtitle', text: 'Recorded clip' }),
      resultMeta,
      h('div', { class: 'motion-result__actions' }, downloadVideoBtn, shareVideoBtn));

    function resolveRecordingSupport() {
      const Recorder = win?.MediaRecorder ?? globalThis.MediaRecorder;
      if (typeof Recorder !== 'function' || typeof frame.canvas.captureStream !== 'function') {
        return {
          supported: false,
          Recorder: null,
          negotiated: null,
          reason: 'MediaRecorder or canvas capture is not available in this browser.',
        };
      }
      const negotiated = negotiateVideoMime({
        isTypeSupported: (mime) => {
          try { return Recorder.isTypeSupported(mime) === true; } catch { return false; }
        },
      });
      if (!negotiated) {
        return {
          supported: false,
          Recorder,
          negotiated: null,
          reason: 'This browser does not offer a supported video recording format.',
        };
      }
      return { supported: true, Recorder, negotiated, reason: '' };
    }
    let recordSupport = resolveRecordingSupport();

    // ---------- DOM: preview panel ----------
    const actions = createPreviewActions({
      onDownload: async () => {
        if (exportBusy || recording) return;
        if (validateBeforeExport()) return;
        exportBusy = true;
        try {
          exportStatus.set('working', 'Rendering PNG still…');
          const blob = await createStillBlob();
          await deliverImageDownload({
            blob,
            filename: exportFilename(TOOL_ID, 'still', 'png'),
            notify,
            status: exportStatus,
          });
        } catch (error) {
          exportStatus.set('error', 'Export failed.');
          notify({ type: 'error', title: 'Still export failed', message: error?.message || 'The still image could not be created.' });
        } finally {
          exportBusy = false;
        }
      },
      onShare: async () => {
        if (exportBusy || recording) return;
        if (validateBeforeExport()) return;
        exportBusy = true;
        try {
          exportStatus.set('working', 'Rendering PNG still…');
          const blob = await createStillBlob();
          await deliverImageShare({
            blob,
            filename: exportFilename(TOOL_ID, 'still', 'png'),
            title: 'Captioned clip still',
            text: state().caption.trim() || 'A captioned still made with Vireo Studio.',
            notify,
            status: exportStatus,
          });
        } catch (error) {
          exportStatus.set('error', 'Share failed.');
          notify({ type: 'error', title: 'Still share failed', message: error?.message || 'The still image could not be created for sharing.' });
        } finally {
          exportBusy = false;
        }
      },
      onReset: async () => {
        if (recording) {
          notify({ type: 'info', title: 'Stop recording first', message: 'Stop the recorder before resetting this studio.' });
          return;
        }
        const confirmed = await context.confirm({
          title: 'Reset Video Caption Maker?',
          description: 'This clears your clip or GIF, caption, chroma key settings and recorded clip from this studio. The saved media in local storage is removed too.',
          confirmLabel: 'Reset studio',
          cancelLabel: 'Keep my project',
          danger: true,
        });
        if (!confirmed || isAborted()) return;
        const previousId = state().sourceId;
        stopLoop();
        cleanupCurrentSource();
        lastRecording = null;
        const fresh = normalizeMotionState({}, baseDefaults);
        session.update(fresh);
        session.scheduleCurrent();
        await session.flush();
        if (previousId) void drafts.deleteMedia(previousId).catch(() => {});
        exportStatus.set('idle', '');
        recordingStatus.textContent = '';
        syncUi(true);
        refreshControls();
        updateChromaStatus();
        scheduleDraw();
      },
    });

    const previewPanel = h('section', { class: 'preview-panel', attrs: { 'aria-label': 'Video preview' } },
      frame.stage,
      videoHost,
      meta,
      processing,
      playbackBar,
      playbackNote,
      recordRow,
      recordingFormat,
      recordingHint,
      recordingStatus,
      resultPanel,
      actions.element,
      exportStatus.element);

    // ---------- DOM: controls ----------
    const controls = h('section', { class: 'control-panel', attrs: { 'aria-label': 'Motion controls' } });
    controls.append(h('div', { class: 'control-panel__head' },
      h('div', null,
        h('h2', { class: 'control-panel__title', text: 'Motion controls' }),
        h('p', { class: 'control-panel__hint', text: 'Add a clip or GIF, write a caption and choose a background for green-screen replacement.' }))));
    controls.append(session.saveUi.element);

    // Source upload well
    const sourceInput = h('input', {
      id: 'motion-upload',
      type: 'file',
      class: 'file-picker__input',
      accept: MOTION_ACCEPT,
      attrs: { 'aria-describedby': 'motion-source-meta' },
    });
    const sourceLabelText = h('span', { text: 'Choose video or GIF' });
    const sourceLabel = h('label', { class: 'btn btn--ghost btn--small file-picker__label', htmlFor: 'motion-upload' },
      icon('upload', { size: 16 }), sourceLabelText);
    const removeSourceBtn = h('button', { id: 'motion-remove', class: 'btn btn--quiet btn--small', type: 'button', hidden: true },
      icon('trash', { size: 16 }), 'Remove media');
    const sourceMeta = h('p', { class: 'upload-well__meta', id: 'motion-source-meta' });
    const sourceWell = h('div', { class: 'upload-well' },
      h('div', { class: 'upload-well__row' },
        h('span', { class: 'file-picker' }, sourceInput, sourceLabel),
        removeSourceBtn),
      sourceMeta);
    controls.append(sourceWell);

    const captionField = textField({
      id: 'motion-caption',
      label: 'Caption',
      value: state().caption,
      placeholder: 'Write a short caption…',
      multiline: true,
      rows: 2,
      maxLength: MAX_CAPTION,
      hint: 'Draws on every frame in bold text, on up to two lines.',
      signal,
      onInput: (value) => {
        if (state().caption === value) return;
        setState({ caption: value });
      },
    });
    controls.append(captionField.element);

    const captionPositionGroup = chipGroup({
      label: 'Caption position',
      value: state().captionPosition,
      options: CAPTION_POSITIONS.map((item) => ({ id: item.id, label: item.label })),
      signal,
      onChange: (id) => setState({ captionPosition: id }),
    });
    controls.append(h('div', { class: 'field' },
      h('span', { class: 'field__label', attrs: { 'aria-hidden': 'true' }, text: 'Caption position' }),
      h('div', { id: 'motion-caption-positions' }, captionPositionGroup.element)));

    const chromaSwitch = switchControl({
      id: 'motion-chroma',
      label: 'Replace green screen',
      description: 'Keys out a green or blue backdrop and puts the subject over a new coloured background.',
      checked: state().chroma,
      signal,
      onChange: (checked) => {
        setState({ chroma: checked });
      },
    });
    controls.append(chromaSwitch.element);

    const keyGroup = chipGroup({
      label: 'Backdrop colour to remove',
      value: state().keyId,
      options: KEY_COLORS.map((key) => ({ id: key.id, label: key.label, swatches: [key.color] })),
      signal,
      onChange: (id) => {
        setState({ keyId: id });
      },
    });
    const backgroundGroup = chipGroup({
      label: 'New background',
      value: state().background,
      options: MOTION_BACKGROUNDS.map((background) => ({ id: background.id, label: background.label, swatches: background.colors })),
      signal,
      onChange: (id) => {
        setState({ background: id });
      },
    });
    const toleranceField = rangeField({
      id: 'motion-tolerance',
      label: 'Key tolerance',
      min: MIN_TOLERANCE,
      max: MAX_TOLERANCE,
      step: 0.01,
      value: state().tolerance,
      hint: 'Raise it if some backdrop remains. Lower it if parts of the subject disappear.',
      format: (value) => Number(value).toFixed(2),
      signal,
      onInput: (value) => setState({ tolerance: value }),
    });
    const chromaOptions = h('div', { class: 'motion-chroma-options', id: 'motion-chroma-options' },
      h('div', { class: 'field' },
        h('span', { class: 'field__label', attrs: { 'aria-hidden': 'true' }, text: 'Backdrop colour to remove' }),
        h('div', { id: 'motion-key-colors' }, keyGroup.element)),
      toleranceField.element,
      h('div', { class: 'field' },
        h('span', { class: 'field__label', attrs: { 'aria-hidden': 'true' }, text: 'New background' }),
        h('div', { id: 'motion-backgrounds' }, backgroundGroup.element)));
    controls.append(chromaOptions);

    const creditSwitch = switchControl({
      id: 'motion-credit',
      label: 'Credit tag on export',
      description: 'Adds a small “Made with Vireo Studio” tag to stills and recorded clips.',
      checked: state().credit,
      signal,
      onChange: (checked) => setState({ credit: checked }),
    });
    controls.append(creditSwitch.element);
    controls.append(h('p', { class: 'studio-footnote' },
      'GIF files are used as a still first frame. This studio does not decode or export animated GIFs. Only add media you have the right to use.'));

    layout.append(previewPanel, controls);
    page.append(layout);

    // ---------- Source helpers ----------
    function motionCanvasDims() {
      if (sourceReady && sourceWidth > 0 && sourceHeight > 0) return motionDimensions(sourceWidth, sourceHeight);
      return { width: 1280, height: 720 };
    }

    function updateSourceMeta() {
      if (sourceBusy) {
        sourceMeta.textContent = 'Reading media…';
      } else if (sourceReady) {
        const kindLabel = state().sourceKind === 'gif' ? 'GIF used as a still first frame' : state().sourceKind === 'video' ? 'Video' : 'Still image';
        sourceMeta.textContent = `${state().sourceName || 'Media'} · ${kindLabel} · ${sourceWidth}×${sourceHeight} px · stored on this device.`;
      } else {
        sourceMeta.textContent = sourceNotice || 'MP4, WebM, MOV or OGG video up to 30 MB, or a GIF, PNG, JPG or WebP up to 12 MB. Files stay on this device.';
      }
      removeSourceBtn.hidden = !state().sourceId;
    }

    function updatePlayUi() {
      const isVideo = sourceReady && state().sourceKind === 'video' && Boolean(video);
      const locked = recording || sourceBusy;
      playBtn.disabled = !isVideo || locked;
      timeSlider.disabled = !isVideo || locked;
      const isPlaying = Boolean(isVideo && video && !video.paused && !video.ended);
      playBtn.textContent = isPlaying ? '❚❚ Pause' : '▶ Play';
      playBtn.setAttribute('aria-label', isPlaying ? 'Pause preview' : 'Play preview');
      if (isVideo && video) {
        const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
        timeSlider.max = String(duration || 0);
        const current = Math.min(Number(video.currentTime) || 0, duration || 0);
        if (doc.activeElement !== timeSlider) timeSlider.value = String(current);
        timeLabel.textContent = `${formatClock(current)} / ${formatClock(duration)}`;
      } else {
        timeSlider.value = '0';
        timeSlider.max = '0';
        timeLabel.textContent = '0:00 / 0:00';
      }
    }

    function updateRecordUi() {
      recordSupport = resolveRecordingSupport();
      const isVideo = sourceReady && state().sourceKind === 'video';
      recordBtn.disabled = recording
        ? false
        : (!isVideo || sourceBusy || !recordSupport.supported);
      recordBtn.textContent = recording ? '■ Stop recording' : '● Start silent recording';
      recordBtn.setAttribute('aria-label', recording ? 'Stop recording' : 'Start silent recording');
      if (!recordSupport.supported) {
        recordingFormat.textContent = `Video recording is not available here. ${recordSupport.reason} You can still export a PNG still.`;
      } else {
        const ext = (recordSupport.negotiated.extension || extensionForMime(recordSupport.negotiated.mime, 'webm')).toUpperCase();
        recordingFormat.textContent = isVideo
          ? `Recording format: ${ext} · silent, no audio track · up to ${Math.round(MAX_RECORDING_MS / 1000)} s.`
          : `Recording format: ${ext} · silent, no audio track. Add a video clip to record. GIFs and stills export as PNG only.`;
      }
    }

    function updateResultUi() {
      resultPanel.hidden = !lastRecording;
      if (!lastRecording) {
        resultMeta.textContent = '';
        downloadVideoBtn.disabled = true;
        shareVideoBtn.disabled = true;
        return;
      }
      const megabytes = (lastRecording.blob.size / (1024 * 1024)).toFixed(2);
      resultMeta.textContent = `${lastRecording.filename} · ${lastRecording.extension.toUpperCase()} · ${megabytes} MB · silent (no audio track).`;
      downloadVideoBtn.disabled = false;
      shareVideoBtn.disabled = false;
    }

    function refreshControls() {
      updateSourceMeta();
      updatePlayUi();
      updateRecordUi();
      updateResultUi();
    }

    function chipButtons(group) {
      return [...group.buttons.values()];
    }
    const lockTargets = [
      sourceInput,
      removeSourceBtn,
      captionField.input,
      chromaSwitch.input,
      toleranceField.input,
      playBtn,
      timeSlider,
      ...chipButtons(captionPositionGroup),
      ...chipButtons(keyGroup),
      ...chipButtons(backgroundGroup),
    ];

    function setControlsLocked(locked) {
      for (const element of lockTargets) element.disabled = locked;
      if (!locked) refreshControls();
      else {
        updateRecordUi();
      }
    }

    function attachVideoEvents(media, abortSignal) {
      media.addEventListener('loadeddata', () => {
        if (isAborted()) return;
        scheduleDraw();
      }, { signal: abortSignal });
      media.addEventListener('play', () => {
        if (isAborted()) return;
        updatePlayUi();
        ensureLoop();
      }, { signal: abortSignal });
      media.addEventListener('pause', () => {
        if (isAborted()) return;
        stopLoop();
        updatePlayUi();
        scheduleDraw();
      }, { signal: abortSignal });
      media.addEventListener('ended', () => {
        if (isAborted()) return;
        if (recording) {
          stopRecording();
        } else {
          stopLoop();
          updatePlayUi();
          scheduleDraw();
        }
      }, { signal: abortSignal });
      media.addEventListener('timeupdate', () => {
        if (isAborted() || recording) return;
        updatePlayUi();
      }, { signal: abortSignal });
      media.addEventListener('seeked', () => {
        if (isAborted()) return;
        updatePlayUi();
        if (!loopRunning) scheduleDraw();
      }, { signal: abortSignal });
      media.addEventListener('error', () => {
        if (isAborted()) return;
        notify({ type: 'error', title: 'Video playback problem', message: 'The video could not be played in this browser. Try another clip or export a PNG still.' });
      }, { signal: abortSignal });
    }

    function cleanupPrepared(prepared) {
      if (!prepared) return;
      if (prepared.url) {
        try { URL.revokeObjectURL(prepared.url); } catch { /* already revoked */ }
      }
      if (prepared.imageHandle) prepared.imageHandle.close();
      if (prepared.video) {
        try {
          prepared.video.pause();
          prepared.video.removeAttribute('src');
          prepared.video.load();
        } catch { /* ignore */ }
      }
    }

    function cleanupCurrentSource() {
      stopLoop();
      if (videoAbort) {
        videoAbort.abort();
        videoAbort = null;
      }
      if (video) {
        try {
          video.pause();
          video.removeAttribute('src');
          video.load();
        } catch { /* ignore */ }
        video = null;
      }
      videoHost.replaceChildren();
      if (objectUrl) {
        try { URL.revokeObjectURL(objectUrl); } catch { /* already revoked */ }
        objectUrl = null;
      }
      if (imageHandle) {
        imageHandle.close();
        imageHandle = null;
      }
      sourceReady = false;
      sourceWidth = 0;
      sourceHeight = 0;
      chromaToken += 1;
      if (workCanvas) {
        releaseCanvas(workCanvas);
        workCanvas = null;
        workCtx = null;
      }
      if (bgCanvas) {
        releaseCanvas(bgCanvas);
        bgCanvas = null;
      }
      backgroundBuffer = null;
      backgroundKey = '';
    }

    function adoptPrepared(prepared) {
      video = prepared.video || null;
      objectUrl = prepared.url || null;
      imageHandle = prepared.imageHandle || null;
      sourceWidth = prepared.width;
      sourceHeight = prepared.height;
      sourceReady = true;
      if (video) {
        videoAbort = new AbortController();
        attachVideoEvents(video, videoAbort.signal);
        videoHost.replaceChildren(video);
      }
    }

    function waitForVideoEvent(media, eventName, timeoutMs) {
      return new Promise((resolve, reject) => {
        let settled = false;
        const cleanup = () => {
          clearTimeout(timer);
          media.removeEventListener(eventName, onEvent);
          media.removeEventListener('error', onError);
        };
        const onEvent = () => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve();
        };
        const onError = () => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new Error('The video could not be decoded. It may be damaged or use a codec this browser does not support.'));
        };
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new Error('The video took too long to load. It may be damaged or very large.'));
        }, timeoutMs);
        media.addEventListener(eventName, onEvent, { once: true });
        media.addEventListener('error', onError, { once: true });
      });
    }

    async function prepareSource(blob, kind) {
      if (kind === 'video') {
        const media = doc.createElement('video');
        media.muted = true;
        media.defaultMuted = true;
        media.playsInline = true;
        media.setAttribute('playsinline', '');
        media.preload = 'auto';
        media.className = 'motion-video visually-hidden';
        media.setAttribute('aria-hidden', 'true');
        const url = URL.createObjectURL(blob);
        media.src = url;
        try {
          media.load();
          await waitForVideoEvent(media, 'loadedmetadata', 15000);
          const dimCheck = validateMotionDimensions(media.videoWidth, media.videoHeight);
          if (!dimCheck.ok) throw new Error(dimCheck.message);
          if (media.readyState < 2) {
            await waitForVideoEvent(media, 'loadeddata', 10000).catch(() => {});
          }
          return { kind, video: media, url, width: media.videoWidth, height: media.videoHeight };
        } catch (error) {
          try { URL.revokeObjectURL(url); } catch { /* ignore */ }
          try {
            media.removeAttribute('src');
            media.load();
          } catch { /* ignore */ }
          throw error;
        }
      }
      const handle = await decodeImageBlob(blob, { document: doc });
      const dimCheck = validateMotionDimensions(handle.width, handle.height);
      if (!dimCheck.ok) {
        handle.close();
        throw new Error(dimCheck.message);
      }
      return { kind, imageHandle: handle, width: handle.width, height: handle.height };
    }

    async function handleSourceFile(file) {
      if (!file || sourceBusy || recording) return;
      const check = validateMotionFile(file);
      if (!check.ok) {
        notify({ type: 'error', title: 'Media not added', message: check.message });
        return;
      }
      sourceBusy = true;
      updateSourceMeta();
      refreshControls();
      let prepared = null;
      try {
        prepared = await prepareSource(file, check.kind);
        if (isAborted()) {
          cleanupPrepared(prepared);
          return;
        }
        const newId = makeMediaId();
        try {
          await drafts.putMedia(newId, file);
        } catch (error) {
          cleanupPrepared(prepared);
          prepared = null;
          notify({
            type: 'error',
            title: 'Media not stored',
            message: error?.code === 'quota'
              ? 'Local storage is full. The media was not added. Remove old drafts or use a smaller file.'
              : 'This browser could not store the media. The media was not added.',
          });
          return;
        }
        if (isAborted()) {
          cleanupPrepared(prepared);
          prepared = null;
          void drafts.deleteMedia(newId).catch(() => {});
          return;
        }
        const previousId = state().sourceId;
        stopLoop();
        cleanupCurrentSource();
        lastRecording = null;
        adoptPrepared(prepared);
        const kind = prepared.kind;
        prepared = null;
        sourceNotice = '';
        setState({ sourceId: newId, sourceName: file.name || 'Media', sourceKind: kind }, { silent: true });
        session.scheduleCurrent();
        refreshControls();
        scheduleDraw();
        if (kind === 'video') {
          exportStatus.set('idle', '');
          notify({ type: 'info', title: 'Video ready', message: 'Use Play to preview, then record a silent clip or download a PNG still.' });
        } else if (kind === 'gif') {
          notify({
            type: 'info',
            title: 'GIF added as a still frame',
            message: 'Animated GIF export is not available. Export a PNG still, or upload a video clip to record.',
          });
        }
        const saved = await session.flush();
        if (saved && previousId) void drafts.deleteMedia(previousId).catch(() => {});
      } catch (error) {
        if (prepared) cleanupPrepared(prepared);
        prepared = null;
        notify({
          type: 'error',
          title: 'Media not added',
          message: error?.message || 'The media could not be opened. Try another file.',
        });
      } finally {
        sourceBusy = false;
        refreshControls();
        updateChromaStatus();
      }
    }

    async function removeSource() {
      if (sourceBusy || recording) return;
      const previousId = state().sourceId;
      sourceNotice = '';
      stopLoop();
      cleanupCurrentSource();
      lastRecording = null;
      setState({ sourceId: null, sourceName: '', sourceKind: null }, { silent: true });
      session.scheduleCurrent();
      exportStatus.set('idle', '');
      recordingStatus.textContent = '';
      refreshControls();
      updateChromaStatus();
      scheduleDraw();
      const saved = await session.flush();
      if (saved && previousId) void drafts.deleteMedia(previousId).catch(() => {});
    }

    async function loadSavedSource() {
      if (!state().sourceId || isAborted()) return;
      sourceBusy = true;
      updateSourceMeta();
      refreshControls();
      let prepared = null;
      try {
        const blob = await drafts.getMedia(state().sourceId);
        if (!blob) throw new Error('Your saved clip or image could not be found. Add it again to continue.');
        let kind = state().sourceKind;
        if (!kind) {
          const check = validateMotionFile({ name: state().sourceName || 'source', type: blob.type || '', size: blob.size });
          if (!check.ok) throw new Error('Your saved media has an unsupported type. Add it again to continue.');
          kind = check.kind;
        }
        prepared = await prepareSource(blob, kind);
        if (isAborted()) {
          cleanupPrepared(prepared);
          return;
        }
        adoptPrepared(prepared);
        const adoptedKind = prepared.kind;
        prepared = null;
        session.update(normalizeMotionState({ ...state(), sourceKind: adoptedKind }, baseDefaults));
        sourceNotice = '';
      } catch (error) {
        sourceNotice = 'Your saved media could not be opened. Add it again to continue.';
        session.update(normalizeMotionState({ ...state(), sourceId: null, sourceName: '', sourceKind: null }, baseDefaults));
        session.scheduleCurrent();
        if (!isAborted()) {
          notify({ type: 'info', title: 'Saved media not loaded', message: error?.message || sourceNotice });
        }
      } finally {
        sourceBusy = false;
        refreshControls();
        updateChromaStatus();
        scheduleDraw();
      }
    }

    // ---------- Chroma key rendering ----------
    function updateChromaStatus() {
      if (!state().chroma) {
        processing.textContent = state().sourceId
          ? 'Green-screen replacement is off. The caption draws on top of every frame.'
          : 'Add a video or GIF to begin. The caption still previews on the placeholder.';
      } else {
        const mode = pixelClient.mode === 'worker' ? 'worker' : pixelClient.mode === 'idle' ? 'worker when available' : 'main thread';
        processing.textContent = `Green-screen replacement runs on the ${mode}. Best results need a bright, even backdrop.`;
      }
      meta.querySelector('#motion-meta').textContent = `${sourceReady ? motionCanvasDims().width : 1280} × ${sourceReady ? motionCanvasDims().height : 720} px · PNG still export`;
      meta.querySelector('#motion-pixel-meta').textContent = state().chroma ? `Chroma key · ${pixelClient.mode === 'worker' ? 'worker' : 'main thread'}` : 'Caption overlay';
    }

    function getBackgroundBuffer(pw, ph) {
      const key = `${state().background}|${pw}x${ph}`;
      if (backgroundBuffer && backgroundKey === key) return backgroundBuffer;
      const preset = getBackgroundPreset(state().background);
      if (!bgCanvas) bgCanvas = doc.createElement('canvas');
      if (bgCanvas.width !== pw) bgCanvas.width = pw;
      if (bgCanvas.height !== ph) bgCanvas.height = ph;
      const bctx = bgCanvas.getContext('2d', { willReadFrequently: true });
      if (!bctx) throw new Error('Canvas is not available in this browser.');
      const gradient = bctx.createLinearGradient(0, 0, pw, ph);
      gradient.addColorStop(0, preset.colors[0]);
      gradient.addColorStop(1, preset.colors[1]);
      bctx.fillStyle = gradient;
      bctx.fillRect(0, 0, pw, ph);
      backgroundBuffer = bctx.getImageData(0, 0, pw, ph);
      backgroundKey = key;
      return backgroundBuffer;
    }

    function getWorkCanvas(pw, ph) {
      if (!workCanvas) workCanvas = doc.createElement('canvas');
      if (workCanvas.width !== pw) workCanvas.width = pw;
      if (workCanvas.height !== ph) workCanvas.height = ph;
      if (!workCtx || workCtx.canvas !== workCanvas) {
        workCtx = workCanvas.getContext('2d', { willReadFrequently: true });
      }
      if (!workCtx) throw new Error('Canvas is not available in this browser.');
      return { canvas: workCanvas, ctx: workCtx };
    }

    function currentSourceElement() {
      if (!sourceReady) return null;
      if (state().sourceKind === 'video') return video && video.readyState >= 2 ? video : null;
      return imageHandle?.source ?? null;
    }

    async function processChromaAt(width, height, token) {
      const source = currentSourceElement();
      if (!source) return null;
      const low = settings.get().lowPerformance === true;
      const proc = width && height
        ? { width, height }
        : motionProcessingSize(sourceWidth, sourceHeight, low ? MOTION_PROCESS_MAX_EDGE_LOW : MOTION_PROCESS_MAX_EDGE);
      const { canvas, ctx } = getWorkCanvas(proc.width, proc.height);
      ctx.save();
      drawImageCover(ctx, source, 0, 0, proc.width, proc.height);
      ctx.restore();
      const frameData = ctx.getImageData(0, 0, proc.width, proc.height);
      const bgData = getBackgroundBuffer(proc.width, proc.height);
      const result = await pixelClient.processChroma(
        { data: frameData.data, width: proc.width, height: proc.height },
        bgData,
        {
          keyColor: getKeyColor(state().keyId).color,
          tolerance: state().tolerance,
          softness: 0.12,
          spill: 0.55,
        },
      );
      if (token !== undefined && (token !== chromaToken || isAborted())) return null;
      const output = ctx.createImageData(result.width, result.height);
      output.data.set(result.data);
      ctx.putImageData(output, 0, 0);
      return canvas;
    }

    async function renderCurrentFrame() {
      if (isAborted()) return;
      const dims = motionCanvasDims();
      const token = ++chromaToken;
      const current = state();
      const low = settings.get().lowPerformance === true;
      try {
        if (current.chroma) {
          let processed = null;
          if (sourceReady) {
            processed = await processChromaAt(null, null, token);
            if (!processed || token !== chromaToken || isAborted()) return;
          }
          paintPreview({
            frame,
            logicalWidth: dims.width,
            logicalHeight: dims.height,
            win,
            lowPerformance: low,
            render: (ctx, W, H) => renderMotion(ctx, W, H, {
              base: processed,
              caption: current.caption,
              captionPosition: current.captionPosition,
              credit: current.credit,
            }),
          });
        } else {
          const base = currentSourceElement();
          paintPreview({
            frame,
            logicalWidth: dims.width,
            logicalHeight: dims.height,
            win,
            lowPerformance: low,
            render: (ctx, W, H) => renderMotion(ctx, W, H, {
              base,
              caption: current.caption,
              captionPosition: current.captionPosition,
              credit: current.credit,
            }),
          });
        }
        updateChromaStatus();
      } catch (error) {
        if (!frameErrorShown && !isAborted()) {
          frameErrorShown = true;
          notify({ type: 'error', title: 'Preview unavailable', message: error?.message || 'This browser could not draw the preview. Still export may not work here.' });
        }
      }
    }

    function scheduleDraw() {
      if (isAborted() || loopRunning || drawFrame !== null) return;
      const raf = win?.requestAnimationFrame ?? globalThis.requestAnimationFrame;
      if (typeof raf !== 'function') {
        void renderCurrentFrame();
        return;
      }
      drawFrame = raf(() => {
        drawFrame = null;
        void renderCurrentFrame();
      });
    }

    function frameLoopNeeded() {
      return sourceReady && state().sourceKind === 'video' && Boolean(video) && !video.paused && !video.ended;
    }

    function ensureLoop() {
      if (loopRunning || isAborted() || !frameLoopNeeded()) return;
      loopRunning = true;
      const step = async () => {
        if (!loopRunning || isAborted()) {
          loopRunning = false;
          return;
        }
        if (drawFrame !== null) {
          const cancel = win?.cancelAnimationFrame ?? globalThis.cancelAnimationFrame;
          if (typeof cancel === 'function') cancel(drawFrame);
          drawFrame = null;
        }
        await renderCurrentFrame();
        if (!loopRunning || isAborted() || !frameLoopNeeded()) {
          loopRunning = false;
          return;
        }
        const raf = win?.requestAnimationFrame ?? globalThis.requestAnimationFrame;
        if (typeof raf !== 'function') {
          loopRunning = false;
          return;
        }
        loopFrameId = raf(() => {
          loopFrameId = null;
          void step();
        });
      };
      void step();
    }

    function stopLoop() {
      loopRunning = false;
      if (loopFrameId !== null) {
        const cancel = win?.cancelAnimationFrame ?? globalThis.cancelAnimationFrame;
        if (typeof cancel === 'function') cancel(loopFrameId);
        loopFrameId = null;
      }
    }

    // ---------- Recording ----------
    function stopRecording() {
      if (!recording || stopping) return;
      stopping = true;
      exportStatus.set('working', 'Finishing clip…');
      updateRecordUi();
      try {
        if (recorder && recorder.state !== 'inactive') recorder.stop();
        else finalizeRecording();
      } catch (error) {
        cleanupRecordingState();
        exportStatus.set('error', 'Recording failed.');
        notify({ type: 'error', title: 'Recording failed', message: error?.message || 'The clip could not be finished.' });
      }
    }

    function cleanupRecordingState() {
      recording = false;
      stopping = false;
      if (recordingTimer !== null) {
        clearTimeout(recordingTimer);
        recordingTimer = null;
      }
      if (recordSignal) {
        recordSignal.abort();
        recordSignal = null;
      }
      if (recordingStream) {
        try { recordingStream.getTracks().forEach((track) => track.stop()); } catch { /* ignore */ }
        recordingStream = null;
      }
      recorder = null;
      chunks = [];
      if (video) {
        video.loop = true;
        try { video.pause(); } catch { /* ignore */ }
      }
      stopLoop();
      if (!destroyed) {
        setControlsLocked(false);
        refreshControls();
        scheduleDraw();
      }
    }

    function finalizeRecording() {
      if (destroyed) {
        cleanupRecordingState();
        return;
      }
      const activeRecorder = recorder;
      const mimeType = (activeRecorder && activeRecorder.mimeType)
        || (recordSupport.negotiated && recordSupport.negotiated.mime)
        || '';
      const fallbackExt = (recordSupport.negotiated && recordSupport.negotiated.extension) || 'webm';
      const extension = extensionForMime(mimeType, fallbackExt);
      const captured = new Blob(chunks, { type: mimeType || `video/${extension}` });
      cleanupRecordingState();
      recordingStatus.textContent = '';
      if (!captured.size) {
        lastRecording = null;
        updateResultUi();
        exportStatus.set('error', 'Recording was empty.');
        notify({ type: 'error', title: 'Recording was empty', message: 'No video frames were captured. Play the clip and try again.' });
        return;
      }
      lastRecording = {
        blob: captured,
        filename: exportFilename(TOOL_ID, 'clip', extension),
        mimeType: mimeType || `video/${extension}`,
        extension,
      };
      updateResultUi();
      const megabytes = (captured.size / (1024 * 1024)).toFixed(2);
      exportStatus.set('done', `Clip ready: ${extension.toUpperCase()} · ${megabytes} MB · silent, no audio.`);
      notify({
        type: 'success',
        title: 'Recording ready',
        message: `Saved as ${extension.toUpperCase()} without audio. Use Download video or Share video.`,
      });
    }

    async function waitForSeek(media, timeoutMs = 900) {
      if (!media.seeking && Math.abs(media.currentTime) < 0.01) return;
      await new Promise((resolve) => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          media.removeEventListener('seeked', done);
          resolve();
        };
        const timer = setTimeout(done, timeoutMs);
        media.addEventListener('seeked', done, { once: true });
      });
    }

    async function playVideo() {
      if (!video || state().sourceKind !== 'video') return;
      video.muted = true;
      try {
        await video.play();
      } catch {
        if (!isAborted()) {
          notify({ type: 'info', title: 'Playback did not start', message: 'Press Play to start the preview when you are ready.' });
        }
        updatePlayUi();
      }
    }

    async function startRecording() {
      if (recording || sourceBusy) return;
      if (!sourceReady || state().sourceKind !== 'video' || !video) {
        notify({ type: 'info', title: 'Recording needs a video', message: 'Add a video clip to record. GIFs and stills export as PNG only.' });
        return;
      }
      recordSupport = resolveRecordingSupport();
      if (!recordSupport.supported) {
        updateRecordUi();
        notify({ type: 'error', title: 'Recording is not supported here', message: `${recordSupport.reason} You can still export a PNG still.` });
        return;
      }
      if (video.readyState < 2) {
        notify({ type: 'info', title: 'Video is still loading', message: 'Wait a moment for the first frame, then start recording again.' });
        return;
      }
      exportStatus.set('working', `Preparing ${recordSupport.negotiated.extension.toUpperCase()} recording…`);
      try {
        stopLoop();
        if (drawFrame !== null) {
          const cancel = win?.cancelAnimationFrame ?? globalThis.cancelAnimationFrame;
          if (typeof cancel === 'function') cancel(drawFrame);
          drawFrame = null;
        }
        try { video.currentTime = 0; } catch { /* seek is optional */ }
        await waitForSeek(video, 900);
        if (isAborted()) return;
        if (drawFrame === null) {
          // Paint the first frame before capture starts.
          await renderCurrentFrame();
          if (isAborted()) return;
        }
        recordSupport = resolveRecordingSupport();
        if (!recordSupport.supported) throw new Error(recordSupport.reason);
        chunks = [];
        stopping = false;
        lastRecording = null;
        updateResultUi();
        recordingStream = frame.canvas.captureStream(30);
        recordSignal = new AbortController();
        recorder = new recordSupport.Recorder(recordingStream, {
          mimeType: recordSupport.negotiated.mime,
          videoBitsPerSecond: 3_000_000,
        });
        recorder.addEventListener('dataavailable', (event) => {
          if (event.data && event.data.size > 0) chunks.push(event.data);
        }, { signal: recordSignal.signal });
        recorder.addEventListener('error', () => {
          if (!recording || stopping) return;
          notify({ type: 'error', title: 'Recording error', message: 'The browser reported a recorder error. The clip may be incomplete.' });
          stopRecording();
        }, { signal: recordSignal.signal });
        recorder.addEventListener('stop', () => {
          finalizeRecording();
        }, { signal: recordSignal.signal });
        recording = true;
        video.loop = false;
        setControlsLocked(true);
        updateRecordUi();
        recorder.start();
        recordingTimer = setTimeout(() => {
          if (recording) stopRecording();
        }, MAX_RECORDING_MS);
        recordingStatus.textContent = `Recording ${recordSupport.negotiated.extension.toUpperCase()} · silent, no audio…`;
        exportStatus.set('working', `Recording ${recordSupport.negotiated.extension.toUpperCase()} · silent…`);
        await playVideo();
        if (isAborted()) return;
        updatePlayUi();
        ensureLoop();
      } catch (error) {
        if (recording || recorder) {
          cleanupRecordingState();
        } else {
          setControlsLocked(false);
          refreshControls();
        }
        exportStatus.set('error', 'Recording could not start.');
        if (!isAborted()) {
          notify({ type: 'error', title: 'Recording could not start', message: error?.message || 'This browser could not start the recorder.' });
        }
      }
    }

    // ---------- Still export ----------
    function validateBeforeExport() {
      const check = validateMotionState(state());
      if (!check.ok) {
        notify({ type: 'info', title: 'Add media first', message: check.message });
        return true;
      }
      if (!sourceReady) {
        notify({ type: 'info', title: 'Media is still loading', message: 'Wait for the preview to show your clip or GIF, then export again.' });
        return true;
      }
      return false;
    }

    async function createStillBlob() {
      const dims = motionCanvasDims();
      const W = dims.width;
      const H = dims.height;
      const canvas = doc.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      let processedCanvas = null;
      try {
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas is not available in this browser.');
        if (!currentSourceElement()) throw new Error('The video frame is not ready yet. Play or seek the clip, then export again.');
        if (state().chroma) {
          processedCanvas = await processChromaAt(W, H);
          if (!processedCanvas) throw new Error('The frame could not be prepared for export.');
          renderMotion(ctx, W, H, {
            base: processedCanvas,
            caption: state().caption,
            captionPosition: state().captionPosition,
            credit: state().credit,
          });
        } else {
          renderMotion(ctx, W, H, {
            base: currentSourceElement(),
            caption: state().caption,
            captionPosition: state().captionPosition,
            credit: state().credit,
          });
        }
        return await canvasToBlob(canvas, { type: 'image/png' });
      } finally {
        // processChromaAt reuses the shared work canvas, so nothing extra to release here.
        processedCanvas = null;
        releaseCanvas(canvas);
      }
    }

    // ---------- UI helpers ----------
    function setState(patch, { silent = false } = {}) {
      const current = state();
      const next = normalizeMotionState({ ...current, ...patch }, baseDefaults);
      if (JSON.stringify(next) === JSON.stringify(current)) return;
      session.update(next);
      if (!silent) syncUi();
      updateChromaStatus();
      scheduleDraw();
    }

    function syncUi(forceText = false) {
      const current = state();
      if (forceText && captionField.input.value !== current.caption) captionField.input.value = current.caption;
      captionPositionGroup.setValue(current.captionPosition);
      chromaSwitch.setChecked(current.chroma);
      chromaOptions.hidden = !current.chroma;
      keyGroup.setValue(current.keyId);
      toleranceField.setValue(current.tolerance);
      backgroundGroup.setValue(current.background);
      creditSwitch.setChecked(current.credit);
    }

    // ---------- Event listeners ----------
    sourceInput.addEventListener('change', () => {
      const file = sourceInput.files && sourceInput.files[0];
      sourceInput.value = '';
      if (file) void handleSourceFile(file);
    }, { signal });
    removeSourceBtn.addEventListener('click', () => { void removeSource(); }, { signal });

    playBtn.addEventListener('click', async () => {
      if (!video || state().sourceKind !== 'video' || recording) return;
      if (video.paused || video.ended) {
        if (video.ended) {
          try { video.currentTime = 0; } catch { /* ignore */ }
        }
        await playVideo();
      } else {
        video.pause();
      }
    }, { signal });

    timeSlider.addEventListener('input', () => {
      if (!video || state().sourceKind !== 'video') return;
      const nextTime = Number(timeSlider.value);
      if (Number.isFinite(nextTime)) {
        try { video.currentTime = nextTime; } catch { /* seek may fail on some files */ }
      }
      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
      timeLabel.textContent = `${formatClock(nextTime)} / ${formatClock(duration)}`;
      if (video.paused) scheduleDraw();
    }, { signal });

    recordBtn.addEventListener('click', () => {
      if (recording) stopRecording();
      else void startRecording();
    }, { signal });

    downloadVideoBtn.addEventListener('click', async () => {
      if (!lastRecording || exportBusy) return;
      exportBusy = true;
      try {
        await deliverImageDownload({
          blob: lastRecording.blob,
          filename: lastRecording.filename,
          notify,
          status: exportStatus,
        });
      } finally {
        exportBusy = false;
      }
    }, { signal });

    shareVideoBtn.addEventListener('click', async () => {
      if (!lastRecording || exportBusy) return;
      exportBusy = true;
      try {
        await deliverImageShare({
          blob: lastRecording.blob,
          filename: lastRecording.filename,
          title: 'Captioned clip',
          text: 'A captioned clip made with Vireo Studio. This clip is silent (no audio track).',
          notify,
          status: exportStatus,
        });
      } finally {
        exportBusy = false;
      }
    }, { signal });

    function onSettingsChange() {
      backgroundBuffer = null;
      backgroundKey = '';
      updateChromaStatus();
      scheduleDraw();
    }
    settings.addEventListener('change', onSettingsChange, { signal: lifecycle.signal });

    // Save battery and memory when the tab is hidden: stop recording and pause playback.
    function onVisibilityChange() {
      if (!doc.hidden) return;
      if (recording) {
        stopRecording();
        return;
      }
      if (video && !video.paused) {
        try { video.pause(); } catch { /* pause is best effort */ }
      }
    }
    doc.addEventListener('visibilitychange', onVisibilityChange, { signal: lifecycle.signal });

    let resizeObserver = null;

    // ---------- Mount ----------
    root.replaceChildren(page);
    syncUi(true);
    refreshControls();
    updateChromaStatus();
    scheduleDraw();

    await loadSavedSource();

    if (!isAborted()) {
      syncUi(true);
      refreshControls();
      updateChromaStatus();
      scheduleDraw();
      notifyDraftLoadError(session.loadError, notify, 'Your saved caption draft could not be loaded. Starting fresh.');
    }

    if (typeof win?.ResizeObserver === 'function') {
      resizeObserver = new win.ResizeObserver(() => {
        if (!recording) scheduleDraw();
      });
      resizeObserver.observe(frame.fit);
    } else if (typeof win?.addEventListener === 'function') {
      win.addEventListener('resize', () => { if (!recording) scheduleDraw(); }, { signal: lifecycle.signal, passive: true });
    }

    const instance = {
      serialize() {
        return { state: normalizeMotionState(state(), baseDefaults) };
      },
      restore(payload) {
        const raw = payload && typeof payload === 'object' && payload.state && typeof payload.state === 'object' ? payload.state : payload;
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
        if (recording) return false;
        const next = normalizeMotionState(raw, baseDefaults);
        if (next.sourceId !== state().sourceId) {
          stopLoop();
          cleanupCurrentSource();
          lastRecording = null;
        }
        session.update(next);
        syncUi(true);
        refreshControls();
        updateChromaStatus();
        scheduleDraw();
        if (next.sourceId && !sourceReady) void loadSavedSource();
        return true;
      },
      destroy() {
        destroyed = true;
        lifecycle.abort();
        stopLoop();
        if (drawFrame !== null) {
          const cancel = win?.cancelAnimationFrame ?? globalThis.cancelAnimationFrame;
          if (typeof cancel === 'function') cancel(drawFrame);
          drawFrame = null;
        }
        if (recordingTimer !== null) {
          clearTimeout(recordingTimer);
          recordingTimer = null;
        }
        if (recordSignal) {
          recordSignal.abort();
          recordSignal = null;
        }
        if (recorder) {
          try { if (recorder.state !== 'inactive') recorder.stop(); } catch { /* ignore */ }
          recorder = null;
        }
        if (recordingStream) {
          try { recordingStream.getTracks().forEach((track) => track.stop()); } catch { /* ignore */ }
          recordingStream = null;
        }
        recording = false;
        if (resizeObserver) resizeObserver.disconnect();
        resizeObserver = null;
        pixelClient.terminate();
        cleanupCurrentSource();
        if (bgCanvas) {
          releaseCanvas(bgCanvas);
          bgCanvas = null;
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
    const instance = await buildMotion(context);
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
