import test from 'node:test';
import assert from 'node:assert/strict';
import { AutosaveManager } from '../../js/data/autosave.js';
import { FakeClock, deferred, quotaError, flushMicrotasks } from '../helpers/memory-storage.js';

test('autosave debounces rapid edits and saves only the latest snapshot', async () => {
  const clock = new FakeClock();
  const saves = [];
  const statuses = [];
  const manager = new AutosaveManager({
    save: async (toolId, payload) => { saves.push([toolId, payload]); },
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    now: () => 1234,
  });
  const session = manager.create({ toolId: 'post', debounceMs: 500, onStatus: (event) => statuses.push(event.status) });

  session.schedule({ state: { headline: 'First' } });
  session.schedule({ state: { headline: 'Second' } });
  session.schedule({ state: { headline: 'Latest' } });
  assert.equal(clock.size, 1);
  assert.deepEqual(statuses, ['pending', 'pending', 'pending']);
  assert.equal(saves.length, 0);

  clock.runAll();
  await session.flush();

  assert.equal(saves.length, 1);
  assert.equal(saves[0][0], 'post');
  assert.deepEqual(saves[0][1], { state: { headline: 'Latest' } });
  assert.deepEqual(statuses, ['pending', 'pending', 'pending', 'saving', 'saved']);
  assert.equal(statuses.includes('saved'), true);
});

test('autosave snapshots payloads so later mutations do not leak into the save', async () => {
  const saves = [];
  const manager = new AutosaveManager({ save: async (_toolId, payload) => { saves.push(payload); } });
  const session = manager.create({ toolId: 'caption', debounceMs: 0 });
  const draft = { state: { hook: 'Original' } };
  session.schedule(draft);
  draft.state.hook = 'Mutated after schedule';
  await session.flush();
  assert.equal(saves.length, 1);
  assert.equal(saves[0].state.hook, 'Original');
});

test('autosave queues a second save when an edit arrives during an in-flight save', async () => {
  const clock = new FakeClock();
  const gates = [];
  const saves = [];
  const manager = new AutosaveManager({
    save: (toolId, payload) => {
      saves.push(payload);
      const gate = deferred();
      gates.push(gate);
      return gate.promise;
    },
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
  });
  const session = manager.create({ toolId: 'post', debounceMs: 500 });

  session.schedule({ state: { headline: 'A' } });
  const firstFlush = session.flush();
  await flushMicrotasks();
  assert.equal(saves.length, 1);
  assert.deepEqual(saves[0], { state: { headline: 'A' } });

  session.schedule({ state: { headline: 'B' } });
  assert.equal(session.hasUnsavedChanges(), true);
  assert.equal(clock.size, 1, 'the second edit is waiting on its debounce timer');
  gates[0].resolve();
  await flushMicrotasks(8);
  assert.equal(saves.length, 2);
  assert.deepEqual(saves[1], { state: { headline: 'B' } });
  assert.equal(clock.size, 0, 'the queued save clears the pending debounce timer');
  gates[1].resolve();

  assert.equal(await firstFlush, true);
  assert.equal(session.hasUnsavedChanges(), false);
});

test('autosave reports quota failures, keeps the draft dirty, and succeeds on retry', async () => {
  const clock = new FakeClock();
  let attempts = 0;
  const statuses = [];
  const manager = new AutosaveManager({
    save: async () => {
      attempts += 1;
      if (attempts === 1) throw quotaError();
    },
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
  });
  const session = manager.create({
    toolId: 'meme',
    debounceMs: 500,
    onStatus: (event) => statuses.push({ status: event.status, code: event.code }),
  });

  session.schedule({ state: { topText: 'Quota test' } });
  assert.equal(await session.flush(), false);
  assert.equal(session.state, 'error');
  assert.equal(session.hasUnsavedChanges(), true);
  assert.equal(session.retryCount, 1);
  assert.deepEqual(statuses.at(-1), { status: 'error', code: 'quota' });

  assert.equal(await session.flush(), true);
  assert.equal(session.state, 'saved');
  assert.equal(session.hasUnsavedChanges(), false);
  assert.equal(session.retryCount, 0);
  assert.equal(attempts, 2);
});

test('autosave keeps a newer edit that arrived during a failed save', async () => {
  const clock = new FakeClock();
  const firstGate = deferred();
  const saves = [];
  let attempt = 0;
  const manager = new AutosaveManager({
    save: (_toolId, payload) => {
      attempt += 1;
      saves.push(payload);
      if (attempt === 1) return firstGate.promise;
      return Promise.resolve();
    },
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
  });
  const session = manager.create({ toolId: 'carousel', debounceMs: 500 });
  session.schedule({ state: { cover: 'A' } });
  const firstFlush = session.flush();
  session.schedule({ state: { cover: 'B' } });
  firstGate.reject(quotaError());

  assert.equal(await firstFlush, false);
  assert.equal(session.hasUnsavedChanges(), true);
  assert.equal(session.state, 'error');

  assert.equal(await session.flush(), true);
  assert.equal(saves.length, 2);
  assert.deepEqual(saves[1], { state: { cover: 'B' } });
  assert.equal(session.hasUnsavedChanges(), false);
});

test('flushAll flushes every session and reports the failing tool ids', async () => {
  const clock = new FakeClock();
  const failing = new Set(['meme']);
  const manager = new AutosaveManager({
    save: async (toolId) => { if (failing.has(toolId)) throw quotaError(); },
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
  });
  const meme = manager.create({ toolId: 'meme', debounceMs: 600 });
  const post = manager.create({ toolId: 'post', debounceMs: 600 });
  meme.schedule({ state: { topText: 'x' } });
  post.schedule({ state: { headline: 'y' } });

  const first = await manager.flushAll();
  assert.deepEqual(first, { ok: false, failures: ['meme'] });
  assert.equal(clock.size, 0);
  assert.equal(post.state, 'saved');
  assert.equal(meme.state, 'error');
  assert.equal(manager.hasUnsavedChanges(), true);

  failing.clear();
  const second = await manager.flushAll();
  assert.deepEqual(second, { ok: true, failures: [] });
  assert.equal(manager.hasUnsavedChanges(), false);
});

test('dispose cancels timers and removes the session from its manager', async () => {
  const clock = new FakeClock();
  const saves = [];
  const manager = new AutosaveManager({
    save: async (toolId, payload) => { saves.push(payload); },
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
  });
  const session = manager.create({ toolId: 'brand', debounceMs: 500 });
  session.schedule({ state: { brandName: 'A' } });
  assert.equal(clock.size, 1);
  assert.equal(manager.size, 1);

  session.dispose();
  assert.equal(clock.size, 0);
  assert.equal(manager.size, 0);
  session.schedule({ state: { brandName: 'B' } });
  clock.runAll();
  await manager.flushAll();
  assert.equal(saves.length, 0);
});

test('status listener failures never reject autosave', async () => {
  const manager = new AutosaveManager({ save: async () => {} });
  const session = manager.create({
    toolId: 'story',
    debounceMs: 0,
    onStatus: () => { throw new Error('listener broke'); },
  });
  session.schedule({ state: { headline: 'Still saved' } });
  assert.equal(await session.flush(), true);
  assert.equal(session.state, 'saved');
});
