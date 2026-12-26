import { MAX_MEDIA_BYTES, MAX_MEDIA_EDGE, MAX_MEDIA_PIXELS } from '../data/constants.js';

export const ALLOWED_IMAGE_TYPES = Object.freeze([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

export function validateImageFile(file, {
  maxBytes = MAX_MEDIA_BYTES,
  maxEdge = MAX_MEDIA_EDGE,
  maxPixels = MAX_MEDIA_PIXELS,
} = {}) {
  if (!file) {
    return { ok: false, code: 'empty', message: 'Choose an image file first.' };
  }
  if (typeof file.size !== 'number' || file.size <= 0) {
    return { ok: false, code: 'empty', message: 'That file is empty.' };
  }
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    return { ok: false, code: 'type', message: 'Use a JPG, PNG, WebP or GIF image.' };
  }
  if (file.size > maxBytes) {
    const megabytes = Math.round(maxBytes / (1024 * 1024));
    return { ok: false, code: 'size', message: `That image is larger than ${megabytes} MB. Choose a smaller file.` };
  }
  return { ok: true, code: 'ok', message: '', limits: { maxBytes, maxEdge, maxPixels } };
}

export function validateImageDimensions(width, height, {
  maxEdge = MAX_MEDIA_EDGE,
  maxPixels = MAX_MEDIA_PIXELS,
} = {}) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { ok: false, code: 'dimensions', message: 'The image has invalid dimensions.' };
  }
  if (width > maxEdge || height > maxEdge) {
    return { ok: false, code: 'dimensions', message: `Images must be ${maxEdge} pixels or smaller on each side.` };
  }
  if (width * height > maxPixels) {
    const megapixels = Math.round(maxPixels / 1_000_000);
    return { ok: false, code: 'pixels', message: `That image is over ${megapixels} megapixels. Choose a smaller image to protect memory.` };
  }
  return { ok: true, code: 'ok', message: '' };
}

export function makeMediaId(now = () => Date.now(), random = Math.random) {
  return `img_${now().toString(36)}_${Math.floor(random() * 1_000_000_000).toString(36)}`;
}

/**
 * Decode a Blob into a drawable image source. Any temporary object URL is revoked
 * before returning; the caller owns the returned handle's close() method.
 */
export async function decodeImageBlob(blob, {
  createImageBitmap: createFn,
  document: doc = globalThis.document,
  urlApi = globalThis.URL,
  ImageCtor,
} = {}) {
  const creator = createFn
    ?? (typeof globalThis.createImageBitmap === 'function' ? globalThis.createImageBitmap.bind(globalThis) : null);

  if (creator) {
    let bitmap = null;
    try {
      bitmap = await creator(blob);
    } catch (error) {
      throw new Error('The image could not be read. It may be damaged or in an unsupported format.', { cause: error });
    }
    if (!bitmap || !bitmap.width || !bitmap.height) {
      try { bitmap?.close?.(); } catch { /* ignore */ }
      throw new Error('The image has invalid dimensions.');
    }
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      close() { try { bitmap.close?.(); } catch { /* already closed */ } },
    };
  }

  const ImageClass = ImageCtor ?? doc?.defaultView?.Image ?? globalThis.Image;
  if (typeof ImageClass !== 'function' || !urlApi || typeof urlApi.createObjectURL !== 'function') {
    throw new Error('This browser cannot decode images for editing.');
  }

  let objectUrl = null;
  try {
    objectUrl = urlApi.createObjectURL(blob);
    const image = new ImageClass();
    image.decoding = 'async';
    image.src = objectUrl;
    if (typeof image.decode === 'function') {
      await image.decode();
    } else {
      await new Promise((resolve, reject) => {
        image.addEventListener('load', resolve, { once: true });
        image.addEventListener('error', () => reject(new Error('Image load failed.')), { once: true });
      });
    }
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('Image has invalid dimensions.');
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      close() { /* HTMLImageElement has nothing to release */ },
    };
  } catch (error) {
    throw new Error('The image could not be read. It may be damaged or in an unsupported format.', { cause: error });
  } finally {
    if (objectUrl) urlApi.revokeObjectURL(objectUrl);
  }
}
