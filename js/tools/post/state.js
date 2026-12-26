import { clamp } from '../../utils/canvas.js';

export const TOOL_ID = 'post';
export const MAX_NAME = 44;
export const MAX_HANDLE = 32;
export const MAX_CAPTION = 280;
export const MAX_STAT = 12;
export const MAX_TIMESTAMP = 16;

export const POST_PLATFORMS = Object.freeze([
  { id: 'instagram', label: 'Instagram', width: 1080, height: 1350, fitWidth: 450, accent: '#0095f6', statLabels: ['likes', 'comments', 'shares'] },
  { id: 'x', label: 'X', width: 1080, height: 1080, fitWidth: 500, accent: '#1d9bf0', statLabels: ['likes', 'replies', 'reposts'] },
  { id: 'linkedin', label: 'LinkedIn', width: 1080, height: 1080, fitWidth: 500, accent: '#0a66c2', statLabels: ['reactions', 'comments', 'reposts'] },
  { id: 'tiktok', label: 'TikTok', width: 1080, height: 1350, fitWidth: 450, accent: '#fe2c55', statLabels: ['likes', 'comments', 'shares'] },
]);

export const POST_THEMES = Object.freeze([
  { id: 'light', label: 'Light feed' },
  { id: 'dark', label: 'Dark feed' },
  { id: 'paper', label: 'Paper feed' },
]);

export const DEFAULT_STATE = Object.freeze({
  platform: 'instagram',
  theme: 'light',
  name: 'Vireo Studio',
  handle: '@vireo.studio',
  text: 'Small studios make loud ideas. New drop is live today — save this for your next post.',
  timestamp: '2h',
  likes: '12.4K',
  comments: '318',
  reposts: '96',
  verified: true,
  imageId: null,
  imageName: '',
  credit: false,
});

function text(value, fallback, max) {
  return typeof value === 'string' ? value.slice(0, max) : fallback;
}

export function normalizePostState(raw, defaults = DEFAULT_STATE) {
  const base = defaults ?? DEFAULT_STATE;
  const next = {
    platform: POST_PLATFORMS.some((platform) => platform.id === base.platform) ? base.platform : DEFAULT_STATE.platform,
    theme: POST_THEMES.some((theme) => theme.id === base.theme) ? base.theme : DEFAULT_STATE.theme,
    name: text(base.name, DEFAULT_STATE.name, MAX_NAME),
    handle: text(base.handle, DEFAULT_STATE.handle, MAX_HANDLE),
    text: text(base.text, DEFAULT_STATE.text, MAX_CAPTION),
    timestamp: text(base.timestamp, DEFAULT_STATE.timestamp, MAX_TIMESTAMP),
    likes: text(base.likes, DEFAULT_STATE.likes, MAX_STAT),
    comments: text(base.comments, DEFAULT_STATE.comments, MAX_STAT),
    reposts: text(base.reposts, DEFAULT_STATE.reposts, MAX_STAT),
    verified: Boolean(base.verified),
    imageId: typeof base.imageId === 'string' && base.imageId ? base.imageId.slice(0, 80) : null,
    imageName: typeof base.imageName === 'string' ? base.imageName.slice(0, 120) : '',
    credit: Boolean(base.credit),
  };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return next;
  if (POST_PLATFORMS.some((platform) => platform.id === raw.platform)) next.platform = raw.platform;
  if (POST_THEMES.some((theme) => theme.id === raw.theme)) next.theme = raw.theme;
  const stringFields = {
    name: MAX_NAME, handle: MAX_HANDLE, text: MAX_CAPTION, timestamp: MAX_TIMESTAMP,
    likes: MAX_STAT, comments: MAX_STAT, reposts: MAX_STAT,
  };
  for (const [key, max] of Object.entries(stringFields)) {
    if (typeof raw[key] === 'string') next[key] = raw[key].slice(0, max);
  }
  if (typeof raw.verified === 'boolean') next.verified = raw.verified;
  if (raw.imageId === null) {
    next.imageId = null;
    next.imageName = '';
  } else if (typeof raw.imageId === 'string' && raw.imageId) {
    next.imageId = raw.imageId.slice(0, 80);
    if (typeof raw.imageName === 'string') next.imageName = raw.imageName.slice(0, 120);
  }
  if (typeof raw.credit === 'boolean') next.credit = raw.credit;
  return next;
}

export function validatePostState(state) {
  const normalized = normalizePostState(state);
  const issues = [];
  if (!normalized.name.trim()) issues.push({ field: 'name', message: 'Add a display name.' });
  if (!normalized.text.trim() && !normalized.imageId) issues.push({ field: 'text', message: 'Add caption text or a photo.' });
  return { ok: issues.length === 0, issues, state: normalized };
}

export function getPostPlatform(id) {
  return POST_PLATFORMS.find((platform) => platform.id === id) ?? POST_PLATFORMS[0];
}

export function getPostTheme(id) {
  return POST_THEMES.find((theme) => theme.id === id) ?? POST_THEMES[0];
}

export function platformDimensions(platformId) {
  const platform = getPostPlatform(platformId);
  return { width: platform.width, height: platform.height, fitWidth: platform.fitWidth };
}
