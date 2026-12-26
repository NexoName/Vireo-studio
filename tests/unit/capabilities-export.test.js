import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectCapabilities,
  supportsClipboardWrite,
  supportsFileShare,
} from '../../js/utils/capabilities.js';
import {
  ExportError,
  canvasToBlob,
  detectExportCapabilities,
  downloadBlob,
  exportCanvas,
  exportFilename,
} from '../../js/utils/export.js';
import { MemoryStorage } from '../helpers/memory-storage.js';

class FakeFile {
  constructor(parts, name, options = {}) {
    this.parts = parts;
    this.name = name;
    this.type = options.type ?? '';
    this.size = parts.reduce((total, part) => total + (typeof part === 'string' ? part.length : part.size ?? 0), 0);
  }
}

const fileNavigator = (overrides = {}) => ({
  share: async () => {},
  canShare: (data) => Array.isArray(data?.files) && data.files.every((file) => file.type === 'image/png'),
  ...overrides,
});

test('supportsFileShare requires share, canShare and a File constructor', () => {
  assert.equal(supportsFileShare(null, FakeFile), false);
  assert.equal(supportsFileShare({ canShare: () => true }, FakeFile), false);
  assert.equal(supportsFileShare({ share: async () => {} }, FakeFile), false);
  assert.equal(supportsFileShare({ share: async () => {}, canShare: () => true }, 'missing-file-constructor'), false);
  assert.equal(supportsFileShare({ share: async () => {}, canShare: () => false }, FakeFile), false);
  assert.equal(supportsFileShare({ share: async () => {}, canShare: () => { throw new Error('nope'); } }, FakeFile), false);
  assert.equal(supportsFileShare(fileNavigator(), FakeFile), true);
  assert.equal(supportsFileShare({ share: async () => {}, canShare: (data) => data.files[0].type === 'image/webp' }, FakeFile), false);
});

test('supportsClipboardWrite tolerates missing and throwing APIs', () => {
  assert.equal(supportsClipboardWrite(null), false);
  assert.equal(supportsClipboardWrite({}), false);
  assert.equal(supportsClipboardWrite({ clipboard: { writeText: 'no' } }), false);
  assert.equal(supportsClipboardWrite({ clipboard: { writeText: async () => {} } }), true);
  const throwing = {};
  Object.defineProperty(throwing, 'clipboard', { get() { throw new Error('blocked'); } });
  assert.equal(supportsClipboardWrite(throwing), false);
});

test('detectCapabilities reports false for every missing API without throwing', () => {
  const caps = detectCapabilities({ navigator: null, window: null, document: null, scope: {} });
  assert.equal(caps.share, false);
  assert.equal(caps.fileShare, false);
  assert.equal(caps.clipboardWrite, false);
  assert.equal(caps.serviceWorker, false);
  assert.equal(caps.indexedDB, false);
  assert.equal(caps.localStorage, false);
  assert.equal(caps.canvas, false);
  assert.equal(caps.imageBitmap, false);
  assert.equal(caps.download, false);
});

test('detectCapabilities reports available APIs when feature detection succeeds', () => {
  const doc = { createElement: (tag) => (tag === 'canvas' ? { getContext: () => ({}) } : {}) };
  const urlApi = { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} };
  const scope = {
    indexedDB: {},
    localStorage: new MemoryStorage(),
    OffscreenCanvas: class {},
    createImageBitmap: async () => ({}),
  };
  const caps = detectCapabilities({
    navigator: { share: async () => {}, canShare: () => true, clipboard: { writeText: async () => {} }, serviceWorker: { register: async () => ({}) } },
    window: { URL: urlApi },
    document: doc,
    File: FakeFile,
    scope,
  });
  assert.equal(caps.share, true);
  assert.equal(caps.fileShare, true);
  assert.equal(caps.clipboardWrite, true);
  assert.equal(caps.serviceWorker, true);
  assert.equal(caps.indexedDB, true);
  assert.equal(caps.localStorage, true);
  assert.equal(caps.canvas, true);
  assert.equal(caps.offscreenCanvas, true);
  assert.equal(caps.imageBitmap, true);
  assert.equal(caps.download, true);
});

test('detectExportCapabilities combines download, canvas, file-share and clipboard detection', () => {
  const doc = {
    createElement: (tag) => (tag === 'canvas' ? { getContext: () => ({}) } : {}),
  };
  const urlApi = { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} };
  const capable = detectExportCapabilities({
    navigator: fileNavigator({ clipboard: { writeText: async () => {} } }),
    document: doc,
    urlApi,
    File: FakeFile,
  });
  assert.deepEqual(capable, {
    canDownload: true,
    canCanvasExport: true,
    canShare: true,
    canShareFiles: true,
    canCopyText: true,
  });

  const bare = detectExportCapabilities({ navigator: {}, document: null, urlApi: null, File: FakeFile });
  assert.deepEqual(bare, {
    canDownload: false,
    canCanvasExport: false,
    canShare: false,
    canShareFiles: false,
    canCopyText: false,
  });

  const shareOnly = detectExportCapabilities({
    navigator: { share: async () => {} },
    document: doc,
    urlApi,
    File: FakeFile,
  });
  assert.equal(shareOnly.canShare, true);
  assert.equal(shareOnly.canShareFiles, false);
});

test('exportFilename produces a safe timestamped PNG name', () => {
  const date = new Date('2026-12-25T10:20:30.000Z');
  assert.equal(exportFilename('post', 'square', 'png', date), 'post-square-2026-12-25-10-20-30.png');
  assert.equal(exportFilename('Meme Maker!', '1:1', 'png', date), 'meme-maker-1-1-2026-12-25-10-20-30.png');
  assert.equal(exportFilename('///', '', '', date), 'vireo-vireo-2026-12-25-10-20-30.vireo');
});

test('canvasToBlob and exportCanvas handle success, null blobs and missing APIs', async () => {
  const png = new Blob(['png-bytes'], { type: 'image/png' });
  const okCanvas = { toBlob: (callback) => callback(png) };
  assert.equal(await canvasToBlob(okCanvas, { type: 'image/png' }), png);
  const exported = await exportCanvas(okCanvas, { filename: 'x.png' });
  assert.equal(exported.blob, png);
  assert.equal(exported.filename, 'x.png');
  assert.equal(exported.size, png.size);

  await assert.rejects(canvasToBlob({ toBlob: (callback) => callback(null) }), (error) => error instanceof ExportError && error.code === 'encode-failed');
  await assert.rejects(canvasToBlob({}), (error) => error instanceof ExportError && error.code === 'unsupported');
  await assert.rejects(canvasToBlob({ toBlob: () => { throw new Error('tainted'); } }), (error) => error instanceof ExportError && error.code === 'encode-failed');
});

test('downloadBlob revokes its object URL only after the click and never leaks on failure', () => {
  const events = [];
  let scheduled = null;
  const anchor = {
    style: {},
    click() { events.push('click'); },
    remove() { events.push('remove-anchor'); },
  };
  const doc = {
    createElement: () => anchor,
    body: { append: () => events.push('append-anchor') },
  };
  const urlApi = {
    createObjectURL: () => { events.push('create-url'); return 'blob:one'; },
    revokeObjectURL: (url) => events.push(`revoke:${url}`),
  };

  const result = downloadBlob(new Blob(['x']), 'image.png', {
    document: doc,
    urlApi,
    schedule: (fn, ms) => { scheduled = fn; events.push(`schedule:${ms}`); },
  });
  assert.deepEqual(result, { ok: true, reason: 'downloaded' });
  assert.deepEqual(events, ['create-url', 'append-anchor', 'click', 'remove-anchor', 'schedule:1000']);
  assert.equal(typeof scheduled, 'function');
  scheduled();
  assert.equal(events.at(-1), 'revoke:blob:one');

  const brokenUrl = {
    createObjectURL: () => { throw new Error('blocked'); },
    revokeObjectURL: () => { throw new Error('should not run'); },
  };
  assert.deepEqual(downloadBlob(new Blob(['x']), 'x.png', { document: doc, urlApi: brokenUrl }), { ok: false, reason: 'download-failed' });
  assert.deepEqual(downloadBlob(new Blob(['x']), 'x.png', { document: null, urlApi }), { ok: false, reason: 'download-unavailable' });
});
