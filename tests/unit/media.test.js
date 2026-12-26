import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALLOWED_IMAGE_TYPES,
  decodeImageBlob,
  makeMediaId,
  validateImageDimensions,
  validateImageFile,
} from '../../js/utils/media.js';

test('validateImageFile accepts only allowed non-empty images inside the size limit', () => {
  assert.equal(validateImageFile(null).ok, false);
  assert.equal(validateImageFile({ size: 0, type: 'image/png' }).code, 'empty');
  assert.equal(validateImageFile({ size: 100, type: 'image/svg+xml' }).code, 'type');
  assert.equal(validateImageFile({ size: 100, type: 'text/html' }).code, 'type');
  assert.equal(validateImageFile({ size: 200, type: 'image/jpeg' }, { maxBytes: 100 }).code, 'size');
  for (const type of ALLOWED_IMAGE_TYPES) {
    assert.equal(validateImageFile({ size: 1024, type }).ok, true, type);
  }
  const tooBig = validateImageFile({ size: 13 * 1024 * 1024, type: 'image/png' });
  assert.equal(tooBig.code, 'size');
  assert.match(tooBig.message, /12 MB/);
});

test('validateImageDimensions protects low-memory devices from huge images', () => {
  assert.equal(validateImageDimensions(0, 100).ok, false);
  assert.equal(validateImageDimensions(NaN, 100).ok, false);
  assert.equal(validateImageDimensions(9000, 100).code, 'dimensions');
  assert.equal(validateImageDimensions(100, 9000).code, 'dimensions');
  assert.equal(validateImageDimensions(6000, 5000).code, 'pixels');
  assert.equal(validateImageDimensions(4000, 4000).ok, true);
  assert.equal(validateImageDimensions(1080, 1920).ok, true);
});

test('makeMediaId is prefixed and varies with time and randomness', () => {
  const first = makeMediaId(() => 1000, () => 0.5);
  const second = makeMediaId(() => 2000, () => 0.25);
  assert.match(first, /^img_/);
  assert.notEqual(first, second);
});

test('decodeImageBlob prefers createImageBitmap and exposes a close handle', async () => {
  let closed = false;
  const bitmap = {
    width: 640,
    height: 480,
    close() { closed = true; },
  };
  let received = null;
  const decoded = await decodeImageBlob(new Blob(['x'], { type: 'image/png' }), {
    createImageBitmap: async (blob) => { received = blob; return bitmap; },
  });
  assert.equal(received instanceof Blob, true);
  assert.equal(decoded.source, bitmap);
  assert.equal(decoded.width, 640);
  assert.equal(decoded.height, 480);
  decoded.close();
  assert.equal(closed, true);
});

test('decodeImageBlob rejects invalid or unreadable bitmaps', async () => {
  await assert.rejects(
    decodeImageBlob(new Blob(['x']), { createImageBitmap: async () => ({ width: 0, height: 0, close() {} }) }),
    /invalid dimensions/i,
  );
  await assert.rejects(
    decodeImageBlob(new Blob(['x']), { createImageBitmap: async () => { throw new Error('bad data'); } }),
    /could not be read/i,
  );
  await assert.rejects(
    decodeImageBlob(new Blob(['x']), { createImageBitmap: null, document: null, ImageCtor: undefined, urlApi: null }),
    /cannot decode images/i,
  );
});

test('decodeImageBlob HTMLImageElement fallback revokes its object URL on success and failure', async () => {
  class FakeImage {
    static fail = false;
    constructor() {
      this.naturalWidth = 320;
      this.naturalHeight = 200;
      this.decoding = 'auto';
    }
    set src(value) { this._src = value; }
    async decode() { if (FakeImage.fail) throw new Error('broken image'); }
  }
  const urls = [];
  const urlApi = {
    createObjectURL: () => { urls.push('create'); return 'blob:temp'; },
    revokeObjectURL: (url) => { urls.push(`revoke:${url}`); },
  };

  FakeImage.fail = false;
  const decoded = await decodeImageBlob(new Blob(['x']), { createImageBitmap: null, ImageCtor: FakeImage, urlApi });
  assert.equal(decoded.source instanceof FakeImage, true);
  assert.equal(decoded.width, 320);
  assert.equal(decoded.height, 200);
  assert.deepEqual(urls, ['create', 'revoke:blob:temp']);

  urls.length = 0;
  FakeImage.fail = true;
  await assert.rejects(
    decodeImageBlob(new Blob(['x']), { createImageBitmap: null, ImageCtor: FakeImage, urlApi }),
    /could not be read/i,
  );
  assert.deepEqual(urls, ['create', 'revoke:blob:temp']);
});
