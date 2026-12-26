import test from 'node:test';
import assert from 'node:assert/strict';
import { shareBlob } from '../../js/utils/share.js';
import { copyText } from '../../js/utils/clipboard.js';

class FakeFile {
  constructor(parts, name, options = {}) {
    this.parts = parts;
    this.name = name;
    this.type = options.type ?? '';
    this.size = parts.reduce((total, part) => total + (typeof part === 'string' ? part.length : part.size ?? 0), 0);
  }
}

const blob = new Blob(['image-bytes'], { type: 'image/png' });

test('shareBlob reports unsupported when navigator.share or canShare is missing', async () => {
  assert.deepEqual(await shareBlob(blob, { navigator: null }), { shared: false, reason: 'unsupported' });
  assert.deepEqual(
    await shareBlob(blob, { navigator: { share: async () => { throw new Error('must not be called'); } }, File: FakeFile }),
    { shared: false, reason: 'unsupported' },
  );
});

test('shareBlob does not assume navigator.share supports files', async () => {
  let shareCalls = 0;
  const navigatorLike = {
    share: async () => { shareCalls += 1; },
    canShare: () => false,
  };
  assert.deepEqual(await shareBlob(blob, { navigator: navigatorLike, File: FakeFile }), { shared: false, reason: 'unsupported' });
  assert.equal(shareCalls, 0);

  const throwingCanShare = {
    share: async () => { shareCalls += 1; },
    canShare: () => { throw new Error('probe failed'); },
  };
  assert.deepEqual(await shareBlob(blob, { navigator: throwingCanShare, File: FakeFile }), { shared: false, reason: 'unsupported' });
  assert.equal(shareCalls, 0);

  const textOnly = { share: async () => { shareCalls += 1; } };
  assert.deepEqual(await shareBlob(blob, { navigator: textOnly, File: FakeFile }), { shared: false, reason: 'unsupported' });
  assert.equal(shareCalls, 0);
});

test('shareBlob shares a real File object when the browser supports file sharing', async () => {
  const calls = [];
  const navigatorLike = {
    canShare: (data) => {
      calls.push(['canShare', data.files[0].name, data.files[0].type]);
      return true;
    },
    share: async (data) => {
      calls.push(['share', data.files[0] instanceof FakeFile, data.title, data.text]);
    },
  };
  const result = await shareBlob(blob, {
    filename: 'meme.png',
    title: 'My meme',
    text: 'Made with Vireo Studio',
    navigator: navigatorLike,
    File: FakeFile,
  });
  assert.deepEqual(result, { shared: true, reason: 'shared' });
  assert.deepEqual(calls, [
    ['canShare', 'vireo-share-probe.png', 'image/png'],
    ['canShare', 'meme.png', 'image/png'],
    ['share', true, 'My meme', 'Made with Vireo Studio'],
  ]);
});

test('shareBlob reports cancelled and blocked share sheets without throwing', async () => {
  const cancelNav = {
    canShare: () => true,
    share: async () => {
      const error = new Error('user cancelled');
      error.name = 'AbortError';
      throw error;
    },
  };
  assert.deepEqual(await shareBlob(blob, { navigator: cancelNav, File: FakeFile }), { shared: false, reason: 'cancelled' });

  const blockedNav = {
    canShare: () => true,
    share: async () => {
      const error = new Error('not allowed');
      error.name = 'NotAllowedError';
      throw error;
    },
  };
  assert.deepEqual(await shareBlob(blob, { navigator: blockedNav, File: FakeFile }), { shared: false, reason: 'blocked' });

  const syncThrowNav = {
    canShare: () => true,
    share: () => { throw 'not an error object'; },
  };
  assert.deepEqual(await shareBlob(blob, { navigator: syncThrowNav, File: FakeFile }), { shared: false, reason: 'blocked' });
});

function makeFakeDocument({ execResult = true } = {}) {
  const events = [];
  const active = {
    isConnected: true,
    focus() { events.push('focus-active'); },
  };
  let area = null;
  const doc = {
    activeElement: active,
    body: {
      append(element) { events.push('append'); area = element; },
    },
    createElement(tag) {
      return {
        tagName: String(tag).toUpperCase(),
        value: '',
        style: {},
        attributes: {},
        setAttribute(key, value) { this.attributes[key] = value; },
        focus() { events.push('focus-area'); },
        select() { events.push('select'); },
        setSelectionRange() { events.push('range'); },
        remove() { events.push('remove'); this.removed = true; },
      };
    },
    execCommand(command) { events.push(`exec:${command}`); return execResult; },
  };
  return { doc, events, get area() { return area; } };
}

test('copyText succeeds with the async clipboard API', async () => {
  let written = null;
  const result = await copyText('hello', { navigator: { clipboard: { writeText: async (value) => { written = value; } } } });
  assert.deepEqual(result, { ok: true, method: 'clipboard' });
  assert.equal(written, 'hello');
});

test('copyText falls back to a focused textarea and restores focus', async () => {
  const fixture = makeFakeDocument({ execResult: true });
  const navigatorLike = {
    clipboard: { writeText: async () => { throw new Error('NotAllowedError'); } },
  };
  const result = await copyText('caption text', { navigator: navigatorLike, document: fixture.doc });
  assert.deepEqual(result, { ok: true, method: 'fallback' });
  assert.deepEqual(fixture.events, ['append', 'focus-area', 'select', 'range', 'exec:copy', 'remove', 'focus-active']);
  assert.equal(fixture.area.value, 'caption text');
  assert.equal(fixture.area.removed, true);
  assert.equal(fixture.area.attributes['aria-hidden'], 'true');
});

test('copyText reports blocked clipboard writes after cleaning up', async () => {
  const fixture = makeFakeDocument({ execResult: false });
  const navigatorLike = {
    clipboard: { writeText: () => { throw new Error('sync denial'); } },
  };
  const result = await copyText('cannot copy', { navigator: navigatorLike, document: fixture.doc });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'blocked');
  assert.equal(fixture.area.removed, true);
  assert.deepEqual(fixture.events.slice(-2), ['remove', 'focus-active']);
});

test('copyText is unavailable without a clipboard or a document', async () => {
  const result = await copyText('text', { navigator: null, document: null });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'unavailable');
});
