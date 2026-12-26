import { clamp } from '../../utils/canvas.js';

export const TOOL_ID = 'fried';
export const MAX_LAYERS = 6;
export const MAX_LAYER_TEXT = 80;
export const MIN_FONT_SIZE = 4;
export const MAX_FONT_SIZE = 18;
export const MAX_INTENSITY = 10;
export const MAX_SEED = 9999;

export const LAYER_COLORS = Object.freeze([
  { id: '#ffffff', label: 'White' },
  { id: '#ffe600', label: 'Yellow' },
  { id: '#ff3b3b', label: 'Red' },
  { id: '#4df0ff', label: 'Cyan' },
  { id: '#7dff4d', label: 'Lime' },
  { id: '#ff7ad9', label: 'Pink' },
  { id: '#111111', label: 'Black' },
]);

export const DEFAULT_LAYERS = Object.freeze([
  { id: 'layer_1', text: 'WHEN THE CODE FINALLY COMPILES', x: 0.5, y: 0.13, fontSize: 8.5, color: '#ffffff' },
  { id: 'layer_2', text: 'AND IT WORKS FIRST TRY', x: 0.5, y: 0.87, fontSize: 8, color: '#ffe600' },
]);

export const DEFAULT_STATE = Object.freeze({
  imageId: null,
  imageName: '',
  layers: DEFAULT_LAYERS.map((layer) => ({ ...layer })),
  selectedLayerId: 'layer_1',
  intensity: 6,
  seed: 1337,
  credit: false,
});

export function nextLayerId(layers = []) {
  const ids = new Set((Array.isArray(layers) ? layers : []).map((layer) => layer?.id).filter(Boolean));
  let max = 0;
  for (const id of ids) {
    const match = /^layer_(\d+)$/.exec(id);
    if (match) max = Math.max(max, Number(match[1]));
  }
  let candidate = max + 1;
  while (ids.has(`layer_${candidate}`)) candidate += 1;
  return `layer_${candidate}`;
}

export function normalizeLayer(raw, fallbackId) {
  const item = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const allowedColor = LAYER_COLORS.some((color) => color.id === item.color);
  return {
    id: typeof item.id === 'string' && /^[A-Za-z0-9_-]{1,48}$/.test(item.id)
      ? item.id
      : fallbackId,
    text: typeof item.text === 'string' ? item.text.slice(0, MAX_LAYER_TEXT) : '',
    x: clamp(Math.round((Number(item.x) || 0.5) * 1000) / 1000, 0.02, 0.98),
    y: clamp(Math.round((Number(item.y) || 0.5) * 1000) / 1000, 0.02, 0.98),
    fontSize: clamp(Math.round((Number(item.fontSize) || 8) * 2) / 2, MIN_FONT_SIZE, MAX_FONT_SIZE),
    color: allowedColor ? item.color : '#ffffff',
  };
}

export function normalizeLayers(rawLayers, fallbackLayers = DEFAULT_LAYERS) {
  const source = Array.isArray(rawLayers) ? rawLayers.slice(0, MAX_LAYERS) : [];
  const used = new Set();
  const layers = [];
  for (let index = 0; index < source.length; index += 1) {
    const item = source[index];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    let layer = normalizeLayer(item, `layer_${index + 1}`);
    if (used.has(layer.id)) {
      layer = { ...layer, id: nextLayerId([...layers, ...[...used].map((id) => ({ id }))]) };
    }
    used.add(layer.id);
    layers.push(layer);
  }
  if (layers.length > 0) return layers;
  return fallbackLayers.map((layer, index) => normalizeLayer(layer, `layer_${index + 1}`));
}

export function addLayer(layers = []) {
  const list = normalizeLayers(layers);
  if (list.length >= MAX_LAYERS) return list;
  const id = nextLayerId(list);
  list.push(normalizeLayer({ id, text: 'NEW CAPTION', x: 0.5, y: 0.5, fontSize: 8, color: '#ffffff' }, id));
  return list;
}

export function normalizeFriedState(raw, defaults = DEFAULT_STATE) {
  const base = defaults ?? DEFAULT_STATE;
  const next = {
    imageId: typeof base.imageId === 'string' && base.imageId ? base.imageId.slice(0, 80) : null,
    imageName: typeof base.imageName === 'string' ? base.imageName.slice(0, 120) : '',
    layers: normalizeLayers(base.layers, DEFAULT_LAYERS),
    selectedLayerId: null,
    intensity: clamp(Math.round((Number(base.intensity) || 0) * 2) / 2, 0, MAX_INTENSITY),
    seed: clamp(Math.round(Number(base.seed) || 0), 0, MAX_SEED),
    credit: Boolean(base.credit),
  };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    next.selectedLayerId = next.layers[0].id;
    return next;
  }
  if (raw.imageId === null) {
    next.imageId = null;
    next.imageName = '';
  } else if (typeof raw.imageId === 'string' && raw.imageId) {
    next.imageId = raw.imageId.slice(0, 80);
    if (typeof raw.imageName === 'string') next.imageName = raw.imageName.slice(0, 120);
  }
  if (Array.isArray(raw.layers)) next.layers = normalizeLayers(raw.layers, DEFAULT_LAYERS);
  if (raw.intensity !== undefined) {
    const intensity = Number(raw.intensity);
    if (Number.isFinite(intensity)) next.intensity = clamp(Math.round(intensity * 2) / 2, 0, MAX_INTENSITY);
  }
  if (raw.seed !== undefined) {
    const seed = Number(raw.seed);
    if (Number.isFinite(seed)) next.seed = clamp(Math.round(seed), 0, MAX_SEED);
  }
  if (typeof raw.credit === 'boolean') next.credit = raw.credit;
  const selectedExists = typeof raw.selectedLayerId === 'string' && next.layers.some((layer) => layer.id === raw.selectedLayerId);
  next.selectedLayerId = selectedExists ? raw.selectedLayerId : next.layers[0].id;
  return next;
}

export function validateFriedState(state) {
  const normalized = normalizeFriedState(state);
  const hasText = normalized.layers.some((layer) => layer.text.trim());
  if (!normalized.imageId && !hasText) {
    return { ok: false, message: 'Add a photo or write some caption text first.' };
  }
  return { ok: true, message: '' };
}
