import test from 'node:test';
import assert from 'node:assert/strict';
import { ToolContractError, assertToolModule, mountTool } from '../../js/core/tool-lifecycle.js';

const entry = Object.freeze({ id: 'demo', name: 'Demo Studio', category: 'Demo', load: async () => ({}) });

test('assertToolModule validates the default export and id match', () => {
  assert.throws(() => assertToolModule(null, entry), ToolContractError);
  assert.throws(() => assertToolModule({ default: {} }, entry), ToolContractError);
  assert.throws(() => assertToolModule({ default: { id: 'other', mount() {} } }, entry), (error) => (
    error instanceof ToolContractError && error.code === 'tool-contract' && error.toolId === 'demo'
  ));
  const tool = { id: 'demo', mount() {} };
  assert.equal(assertToolModule({ default: tool }, entry), tool);
  assert.equal(assertToolModule({ tool }, entry), tool);
});

test('mountTool passes registry entry metadata and the module definition, and normalizes a cleanup function', async () => {
  const calls = [];
  let receivedContext = null;
  const module = {
    default: {
      id: 'demo',
      async mount(context) {
        receivedContext = context;
        calls.push('mount');
        return () => { calls.push('cleanup'); };
      },
    },
  };
  const demoEntry = { ...entry, load: async () => module, accent: '#ff7a59' };
  const signal = new AbortController().signal;

  const handle = await mountTool(demoEntry, { root: {}, signal, custom: true });
  assert.equal(receivedContext.tool, demoEntry, 'context.tool is the registry entry');
  assert.equal(receivedContext.definition.id, 'demo');
  assert.equal(receivedContext.signal, signal);
  assert.equal(receivedContext.custom, true);
  assert.equal(typeof handle.destroy, 'function');
  await handle.destroy();
  assert.deepEqual(calls, ['mount', 'cleanup']);
});

test('mountTool preserves an object handle with destroy()', async () => {
  let destroyed = 0;
  const handle = { destroy() { destroyed += 1; } };
  const demoEntry = {
    ...entry,
    load: async () => ({ default: { id: 'demo', mount: async () => handle } }),
  };
  const result = await mountTool(demoEntry, {});
  assert.equal(result, handle);
  result.destroy();
  assert.equal(destroyed, 1);
});

test('mountTool converts load, contract and return-shape failures into ToolContractError', async () => {
  await assert.rejects(
    mountTool({ ...entry, load: async () => { throw new Error('network'); } }, {}),
    (error) => error instanceof ToolContractError && /could not be loaded/.test(error.message),
  );
  await assert.rejects(
    mountTool({ ...entry, load: async () => ({ default: { id: 'wrong', mount() {} } }) }, {}),
    ToolContractError,
  );
  await assert.rejects(
    mountTool({ ...entry, load: async () => ({ default: { id: 'demo', mount: async () => null } }) }, {}),
    (error) => error instanceof ToolContractError && /must return a cleanup/.test(error.message),
  );
  await assert.rejects(
    mountTool({ ...entry, load: async () => ({ default: { id: 'demo', mount: async () => ({ nope: true }) } }) }, {}),
    ToolContractError,
  );
});
