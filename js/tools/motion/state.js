import { clamp } from '../../utils/canvas.js';
import { MAX_MEDIA_BYTES } from '../../data/constants.js';

export const TOOL_ID = 'motion';
export const MAX_CAPTION = 140;
export const MAX_VIDEO_BYTES = 30 * 1024 * 1024;
export const MAX_VIDEO_EDGE = 3840;
export const MAX_VIDEO_PIXELS = 12_000_000;
export const MAX_RECORDING_MS = 30_000;
export const MIN_TOLERANCE = 0.05;
export const MAX_TOLERANCE = 0.7;

export const VIDEO_TYPES = Object.freeze(['video/mp4', 'video/webm', 'video/quicktime', 'video/ogg']);
export const VIDEO_EXTENSIONS = Object.freeze(['mp4', 'webm', 'mov', 'ogv', 'ogg']);
export const STILL_TYPES = Object.freeze(['image/gif', 'image/png', 'image/jpeg', 'image/webp']);
export const STILL_EXTENSIONS = Object.freeze(['gif', 'png', 'jpg', 'jpeg', 'webp']);
export const MOTION_ACCEPT = 'video/mp4,video/webm,video/quicktime,video/ogg,image/gif,image/png,image/jpeg,image/webp,.mp4,.webm,.mov,.ogv,.ogg,.gif,.png,.jpg,.jpeg,.webp';

export const CAPTION_POSITIONS = Object.freeze([
  { id: 'top', label: 'Top' },
  { id: 'bottom', label: 'Bottom' },
]);

export const KEY_COLORS = Object.freeze([
  { id: 'green', label: 'Green screen', color: '#00b140' },
  { id: 'blue', label: 'Blue screen', color: '#0047bb' },
]);

export const MOTION_BACKGROUNDS = Object.freeze([
  { id: 'mint', label: 'Mint', colors: ['#8ef0cf', '#3fae9a'] },
  { id: 'sunset', label: 'Sunset', colors: ['#ffb07a', '#ff5d73'] },
  { id: 'sky', label: 'Sky', colors: ['#8ecbff', '#4d74ff'] },
  { id: 'gold', label: 'Gold', colors: ['#ffe08a', '#e59a2f'] },
  { id: 'ink', label: 'Ink', colors: ['#2a2f42', '#0b0d15'] },
]);

export const DEFAULT_STATE = Object.freeze({
  sourceId: null,
  sourceName: '',
  sourceKind: null,
  caption: 'WHEN THE BEAT DROPS',
  captionPosition: 'bottom',
  chroma: false,
  keyId: 'green',
  tolerance: 0.34,
  background: 'mint',
  credit: false,
});

export function getKeyColor(id) {
  return KEY_COLORS.find((key) => key.id === id) ?? KEY_COLORS[0];
}

export function getBackgroundPreset(id) {
  return MOTION_BACKGROUNDS.find((background) => background.id === id) ?? MOTION_BACKGROUNDS[0];
}

function fileExtension(name) {
  const value = String(name ?? '').toLowerCase();
  const dot = value.lastIndexOf('.');
  return dot >= 0 ? value.slice(dot + 1).replace(/[^a-z0-9]/g, '') : '';
}

function fileMime(file) {
  return String(file?.type ?? '').toLowerCase().split(';')[0].trim();
}

/**
 * Validate an uploaded clip, GIF or image before decoding. Checks type, extension
 * and size, and returns the kind of source to open.
 */
export function validateMotionFile(file) {
  if (!file) return { ok: false, code: 'empty', message: 'Choose a video or GIF first.', kind: null };
  if (typeof file.size !== 'number' || file.size <= 0) {
    return { ok: false, code: 'empty', message: 'That file is empty.', kind: null };
  }
  const mime = fileMime(file);
  const ext = fileExtension(file.name || '');
  const videoMime = VIDEO_TYPES.includes(mime);
  const videoExt = VIDEO_EXTENSIONS.includes(ext);
  const stillMime = STILL_TYPES.includes(mime);
  const stillExt = STILL_EXTENSIONS.includes(ext);
  const looksVideo = videoMime || videoExt;
  const looksStill = stillMime || stillExt;

  if (looksVideo && looksStill && mime && !videoMime && !stillMime) {
    return { ok: false, code: 'type', message: 'The file type and extension do not match. Choose an MP4, WebM, MOV, OGG, GIF, PNG, JPG or WebP file.', kind: null };
  }
  if (looksVideo) {
    if (mime && !videoMime) {
      return { ok: false, code: 'type', message: 'Use an MP4, WebM, MOV or OGG video. Other video formats may not decode in this browser.', kind: null };
    }
    if (ext && !videoExt && videoMime) {
      return { ok: false, code: 'type', message: 'The video extension does not match its type. Choose an MP4, WebM, MOV or OGG video.', kind: null };
    }
    if (file.size > MAX_VIDEO_BYTES) {
      const megabytes = Math.round(MAX_VIDEO_BYTES / (1024 * 1024));
      return { ok: false, code: 'size', message: `That video is larger than ${megabytes} MB. Choose a shorter or smaller clip.`, kind: null };
    }
    return { ok: true, code: 'ok', message: '', kind: 'video' };
  }
  if (looksStill) {
    if (mime && !stillMime) {
      return { ok: false, code: 'type', message: 'Use a GIF, PNG, JPG or WebP still image.', kind: null };
    }
    if (file.size > MAX_MEDIA_BYTES) {
      const megabytes = Math.round(MAX_MEDIA_BYTES / (1024 * 1024));
      return { ok: false, code: 'size', message: `That image is larger than ${megabytes} MB. Choose a smaller file.`, kind: null };
    }
    const kind = mime === 'image/gif' || (!mime && ext === 'gif') ? 'gif' : 'image';
    return { ok: true, code: 'ok', message: '', kind };
  }
  return { ok: false, code: 'type', message: 'Use an MP4, WebM, MOV or OGG video, a GIF, or a PNG, JPG or WebP image.', kind: null };
}

export function validateMotionDimensions(width, height, {
  maxEdge = MAX_VIDEO_EDGE,
  maxPixels = MAX_VIDEO_PIXELS,
} = {}) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { ok: false, code: 'dimensions', message: 'The media has invalid dimensions and could not be opened.' };
  }
  if (width > maxEdge || height > maxEdge) {
    return { ok: false, code: 'dimensions', message: `Media must be ${maxEdge} pixels or smaller on each side.` };
  }
  if (width * height > maxPixels) {
    const megapixels = Math.round(maxPixels / 1_000_000);
    return { ok: false, code: 'pixels', message: `That media is over ${megapixels} megapixels. Choose a smaller file to protect memory.` };
  }
  return { ok: true, code: 'ok', message: '' };
}

export function normalizeMotionState(raw, defaults = DEFAULT_STATE) {
  const base = defaults ?? DEFAULT_STATE;
  const next = {
    sourceId: typeof base.sourceId === 'string' && base.sourceId ? base.sourceId.slice(0, 80) : null,
    sourceName: typeof base.sourceName === 'string' ? base.sourceName.slice(0, 120) : '',
    sourceKind: ['video', 'gif', 'image'].includes(base.sourceKind) ? base.sourceKind : null,
    caption: typeof base.caption === 'string' ? base.caption.slice(0, MAX_CAPTION) : DEFAULT_STATE.caption,
    captionPosition: CAPTION_POSITIONS.some((item) => item.id === base.captionPosition) ? base.captionPosition : DEFAULT_STATE.captionPosition,
    chroma: Boolean(base.chroma),
    keyId: KEY_COLORS.some((key) => key.id === base.keyId) ? base.keyId : DEFAULT_STATE.keyId,
    tolerance: clamp(Math.round((Number(base.tolerance) || DEFAULT_STATE.tolerance) * 100) / 100, MIN_TOLERANCE, MAX_TOLERANCE),
    background: MOTION_BACKGROUNDS.some((item) => item.id === base.background) ? base.background : DEFAULT_STATE.background,
    credit: Boolean(base.credit),
  };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    if (!next.sourceId) {
      next.sourceKind = null;
      next.sourceName = '';
    }
    return next;
  }
  if (raw.sourceId === null) {
    next.sourceId = null;
    next.sourceName = '';
    next.sourceKind = null;
  } else if (typeof raw.sourceId === 'string' && raw.sourceId) {
    next.sourceId = raw.sourceId.slice(0, 80);
    if (typeof raw.sourceName === 'string') next.sourceName = raw.sourceName.slice(0, 120);
    if (['video', 'gif', 'image'].includes(raw.sourceKind)) next.sourceKind = raw.sourceKind;
  }
  if (typeof raw.caption === 'string') next.caption = raw.caption.slice(0, MAX_CAPTION);
  if (CAPTION_POSITIONS.some((item) => item.id === raw.captionPosition)) next.captionPosition = raw.captionPosition;
  if (typeof raw.chroma === 'boolean') next.chroma = raw.chroma;
  if (KEY_COLORS.some((key) => key.id === raw.keyId)) next.keyId = raw.keyId;
  if (raw.tolerance !== undefined) {
    const tolerance = Number(raw.tolerance);
    if (Number.isFinite(tolerance)) next.tolerance = clamp(Math.round(tolerance * 100) / 100, MIN_TOLERANCE, MAX_TOLERANCE);
  }
  if (MOTION_BACKGROUNDS.some((item) => item.id === raw.background)) next.background = raw.background;
  if (typeof raw.credit === 'boolean') next.credit = raw.credit;
  return next;
}

export function validateMotionState(state) {
  const normalized = normalizeMotionState(state);
  if (!normalized.sourceId || !normalized.sourceKind) {
    return { ok: false, message: 'Add a video, GIF or image first.' };
  }
  return { ok: true, message: '' };
}

export function formatClock(seconds) {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value < 0) return '0:00';
  const total = Math.floor(value);
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  return `${minutes}:${String(secs).padStart(2, '0')}`;
}
