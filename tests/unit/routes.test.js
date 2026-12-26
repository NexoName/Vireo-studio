import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePath, resolveRoute, toolPath } from '../../js/core/routes.js';

test('normalizePath strips trailing slashes, queries and repeated separators', () => {
  assert.equal(normalizePath(''), '/');
  assert.equal(normalizePath('/'), '/');
  assert.equal(normalizePath('//settings//'), '/settings');
  assert.equal(normalizePath('/studio/meme/?ref=home#top'), '/studio/meme');
  assert.equal(normalizePath('privacy'), '/privacy');
});

test('resolveRoute maps every static page', () => {
  assert.deepEqual(resolveRoute('/'), { name: 'home', path: '/' });
  assert.deepEqual(resolveRoute('/settings'), { name: 'settings', path: '/settings' });
  assert.deepEqual(resolveRoute('/privacy/'), { name: 'privacy', path: '/privacy' });
});

test('resolveRoute maps tool routes and keeps the tool id', () => {
  assert.deepEqual(resolveRoute('/studio/meme'), { name: 'tool', path: '/studio/meme', toolId: 'meme' });
  assert.deepEqual(resolveRoute('/studio/thumbnail/'), { name: 'tool', path: '/studio/thumbnail', toolId: 'thumbnail' });
  assert.equal(toolPath('caption'), '/studio/caption');
});

test('resolveRoute returns not-found for unsupported or malformed paths', () => {
  for (const path of ['/studio', '/studio/', '/studio/Meme', '/studio/meme/extra', '/studio/meme%2F..', '/unknown', '/settings/extra', '/studio/two words']) {
    assert.deepEqual(resolveRoute(path), { name: 'not-found', path: normalizePath(path) }, path);
  }
});
