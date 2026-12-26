import { clamp } from '../../utils/canvas.js';
import { createSeededRandom, hashString } from '../../utils/random.js';

/** Pure pixel operations. No DOM access, so they run in a worker or on the main thread. */

function parseHexColor(hex, fallback) {
  const value = String(hex ?? '').trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(value)) return fallback;
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16),
  ];
}

function quantize(channel, levels) {
  if (levels >= 255) return channel;
  const step = 255 / (levels - 1);
  return Math.round(Math.round(channel / step) * step);
}

/**
 * Deep-fry an RGBA buffer in place. Intensity is 0..10.
 * Adds oversaturation, hard contrast, posterisation, channel clipping and noise.
 */
export function applyDeepFry(data, width, height, { intensity = 6, seed = 1337 } = {}) {
  if (!data || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return data;
  const level = clamp(Number(intensity) || 0, 0, 10);
  if (level <= 0) return data;
  const t = level / 10;
  const random = createSeededRandom(typeof seed === 'number' ? seed : hashString(seed));
  const saturation = 1 + t * 3.2;
  const contrast = 1 + t * 1.75;
  const brightness = 1 + t * 0.05;
  const levels = Math.max(3, Math.round(18 - t * 14));
  const noise = 10 + t * 70;
  const tint = t * 0.28;
  const total = Math.min(data.length, width * height * 4);

  for (let index = 0; index < total; index += 4) {
    const alpha = data[index + 3];
    if (alpha === 0) continue;
    let r = data[index];
    let g = data[index + 1];
    let b = data[index + 2];

    const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
    r = luminance + (r - luminance) * saturation;
    g = luminance + (g - luminance) * saturation;
    b = luminance + (b - luminance) * saturation;

    r = (r - 128) * contrast + 128;
    g = (g - 128) * contrast + 128;
    b = (b - 128) * contrast + 128;

    r *= brightness;
    g *= brightness;
    b *= brightness;

    // Push channels toward clipped reds, yellows and cyan.
    const flare = t > 0.35 ? (random() - 0.5) * tint * 255 : 0;
    r += flare;
    b -= flare * 0.5;

    r = quantize(clamp(r, 0, 255), levels);
    g = quantize(clamp(g, 0, 255), levels);
    b = quantize(clamp(b, 0, 255), levels);

    const grain = (random() - 0.5) * noise;
    data[index] = r + grain + (random() - 0.5) * noise * 0.35;
    data[index + 1] = g + (random() - 0.5) * noise * 0.7;
    data[index + 2] = b + grain - (random() - 0.5) * noise * 0.35;
  }
  return data;
}

function smoothstep(edge0, edge1, value) {
  if (edge1 <= edge0) return value >= edge1 ? 1 : 0;
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Composite a foreground RGBA buffer over a background buffer by keying out a
 * color. keyColor is the backdrop color, tolerance 0..1, softness 0..0.5,
 * spill 0..1 reduces color bleed from the key channel. Mutates fgData in place.
 */
export function applyChromaComposite(fgData, bgData, width, height, {
  keyColor = '#00b140',
  tolerance = 0.34,
  softness = 0.12,
  spill = 0.6,
} = {}) {
  if (!fgData || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return fgData;
  const [kr, kg, kb] = parseHexColor(keyColor, [0, 177, 64]);
  const tol = clamp(Number(tolerance) || 0.34, 0.02, 0.9);
  const soft = clamp(Number(softness) || 0.12, 0.01, 0.45);
  const spillAmount = clamp(Number(spill) || 0.6, 0, 1);
  const maxDistance = Math.sqrt(3 * 255 * 255);
  const hardEdge = tol * 0.46;
  const softEdge = hardEdge + soft * 0.5 + 0.02;
  const hasBackground = Boolean(bgData && bgData.length >= fgData.length);
  // Key channel is whichever channel is strongest in the key color.
  const keyChannel = kg >= kr && kg >= kb ? 1 : (kr >= kb ? 0 : 2);
  const total = Math.min(fgData.length, width * height * 4);

  for (let index = 0; index < total; index += 4) {
    const r = fgData[index];
    const g = fgData[index + 1];
    const b = fgData[index + 2];
    const distance = Math.sqrt((r - kr) ** 2 + (g - kg) ** 2 + (b - kb) ** 2) / maxDistance;
    const alpha = smoothstep(hardEdge, softEdge, distance);

    let outR = r;
    let outG = g;
    let outB = b;

    // Suppress key-channel spill on foreground edges.
    const channels = [outR, outG, outB];
    const keyValue = channels[keyChannel];
    const otherMax = Math.max(channels[(keyChannel + 1) % 3], channels[(keyChannel + 2) % 3]);
    if (keyValue > otherMax && alpha > 0) {
      channels[keyChannel] = keyValue + (otherMax - keyValue) * spillAmount * (1 - alpha * 0.5);
      [outR, outG, outB] = channels;
    }

    if (hasBackground) {
      const bgR = bgData[index];
      const bgG = bgData[index + 1];
      const bgB = bgData[index + 2];
      const bgA = (bgData[index + 3] ?? 255) / 255;
      const fgA = alpha * (fgData[index + 3] / 255);
      const outA = fgA + bgA * (1 - fgA);
      if (outA <= 0) {
        fgData[index] = 0;
        fgData[index + 1] = 0;
        fgData[index + 2] = 0;
        fgData[index + 3] = 0;
      } else {
        fgData[index] = (outR * fgA + bgR * bgA * (1 - fgA)) / outA;
        fgData[index + 1] = (outG * fgA + bgG * bgA * (1 - fgA)) / outA;
        fgData[index + 2] = (outB * fgA + bgB * bgA * (1 - fgA)) / outA;
        fgData[index + 3] = outA * 255;
      }
    } else {
      fgData[index] = outR;
      fgData[index + 1] = outG;
      fgData[index + 2] = outB;
      fgData[index + 3] = alpha * fgData[index + 3];
    }
  }
  return fgData;
}

export const PIXEL_OPERATIONS = Object.freeze({ fry: applyDeepFry, chroma: applyChromaComposite });
