import test from 'node:test';
import assert from 'node:assert/strict';

const modules = [
  ['fontlab', '../../js/tools/fontlab/index.js'],
  ['symbols', '../../js/tools/symbols/index.js'],
  ['aura', '../../js/tools/aura/index.js'],
  ['post', '../../js/tools/post/index.js'],
  ['chat', '../../js/tools/chat/index.js'],
  ['fried', '../../js/tools/fried/index.js'],
  ['motion', '../../js/tools/motion/index.js'],
];

test('every tool module default-exports the full lifecycle contract and uses its registry id', async () => {
  for (const [id, path] of modules) {
    const loaded = await import(path);
    const tool = loaded.default;
    assert.ok(tool, `${id} should have a default export`);
    assert.equal(tool.id, id);
    for (const method of ['mount', 'serialize', 'restore', 'destroy']) {
      assert.equal(typeof tool[method], 'function', `${id}.${method} should be a function`);
    }
    assert.equal(tool.serialize(), null, `${id}.serialize() before mount is null`);
    assert.equal(tool.restore({ state: {} }), false, `${id}.restore() before mount is false`);
    assert.doesNotThrow(() => tool.destroy(), `${id}.destroy() before mount is safe`);
  }
});
