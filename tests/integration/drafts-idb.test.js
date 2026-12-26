import test from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import { DraftRepository } from '../../js/data/drafts.js';
import { openDatabase } from '../../js/data/idb.js';
import { StorageError } from '../../js/data/errors.js';
import { AutosaveManager } from '../../js/data/autosave.js';
import { quotaError } from '../helpers/memory-storage.js';

let dbSequence = 0;

function makeRepository({ now, indexedDB = new IDBFactory() } = {}) {
  dbSequence += 1;
  const clock = now ?? { value: 100 };
  const repo = new DraftRepository({
    indexedDB,
    dbName: `vireo-test-${dbSequence}`,
    now: () => clock.value,
  });
  return { repo, clock, indexedDB };
}

function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.addEventListener('complete', () => resolve(), { once: true });
    tx.addEventListener('abort', () => reject(tx.error ?? new Error('aborted')), { once: true });
    tx.addEventListener('error', () => reject(tx.error ?? new Error('failed')), { once: true });
  });
}

test('openDatabase upgrades a fresh database with drafts and media stores', async () => {
  const indexedDB = new IDBFactory();
  const db = await openDatabase({ indexedDB, name: 'vireo-schema-test', version: 1 });
  assert.equal(db.objectStoreNames.contains('drafts'), true);
  assert.equal(db.objectStoreNames.contains('media'), true);
  const tx = db.transaction(['drafts'], 'readonly');
  assert.equal(tx.objectStore('drafts').indexNames.contains('updatedAt'), true);
  db.close();
});

test('DraftRepository saves, lists, updates and deletes drafts with versioned records', async () => {
  const { repo, clock } = makeRepository();
  assert.equal(repo.available, true);
  assert.deepEqual(await repo.listDrafts(), []);

  clock.value = 100;
  await repo.saveDraft('meme', { state: { topText: 'one' } });
  clock.value = 200;
  await repo.saveDraft('post', { state: { headline: 'two' } });
  clock.value = 300;
  await repo.saveDraft('meme', { state: { topText: 'updated' } });

  const meme = await repo.getDraft('meme');
  assert.equal(meme.toolId, 'meme');
  assert.equal(meme.version, 1);
  assert.equal(meme.updatedAt, 300);
  assert.deepEqual(meme.payload, { state: { topText: 'updated' } });

  const listed = await repo.listDrafts();
  assert.deepEqual(listed.map((draft) => draft.toolId), ['meme', 'post']);
  assert.deepEqual(listed.map((draft) => draft.updatedAt), [300, 200]);
  assert.equal(await repo.getDraft('missing'), null);

  await repo.deleteDraft('post');
  assert.deepEqual((await repo.listDrafts()).map((draft) => draft.toolId), ['meme']);

  await repo.clearAll();
  assert.deepEqual(await repo.listDrafts(), []);
});

test('DraftRepository stores and deletes media blobs separately', async () => {
  const { repo } = makeRepository();
  const blob = new Blob(['fake-png-bytes'], { type: 'image/png' });
  assert.equal(await repo.getMedia(null), null);
  assert.equal(await repo.getMedia('missing'), null);

  assert.equal(await repo.putMedia('img_1', blob), 'img_1');
  const stored = await repo.getMedia('img_1');
  assert.equal(stored instanceof Blob, true);
  assert.equal(stored.size, blob.size);
  assert.equal(stored.type, 'image/png');

  await repo.deleteMedia('img_1');
  assert.equal(await repo.getMedia('img_1'), null);
  await repo.deleteMedia('missing');
});

test('draft migrations upgrade legacy records, drop transient fields and ignore future versions', async () => {
  const { repo, indexedDB } = makeRepository();
  const db = await repo._db();
  const tx = db.transaction(['drafts'], 'readwrite');
  tx.objectStore('drafts').put({
    toolId: 'legacy',
    payload: { values: { headline: 'Old shape' }, previewUrl: 'blob:stale-object-url' },
    updatedAt: 50,
  });
  tx.objectStore('drafts').put({
    toolId: 'future',
    payload: { state: { headline: 'From a future version' } },
    updatedAt: 60,
    version: 99,
  });
  tx.objectStore('drafts').put({ toolId: '', payload: { state: {} }, updatedAt: 70 });
  await transactionDone(tx);

  const legacy = await repo.getDraft('legacy');
  assert.equal(legacy.version, 1);
  assert.deepEqual(legacy.payload, { state: { headline: 'Old shape' } });
  assert.equal('previewUrl' in legacy.payload, false);
  assert.equal(await repo.getDraft('future'), null);

  const listed = await repo.listDrafts();
  assert.deepEqual(listed.map((draft) => draft.toolId), ['legacy']);

  // The upgraded record reads the same way on a fresh repository instance.
  const reopened = new DraftRepository({ indexedDB, dbName: repo._dbName, now: () => 10 });
  assert.deepEqual((await reopened.getDraft('legacy')).payload, { state: { headline: 'Old shape' } });
  await reopened.close();
});

test('an unavailable IndexedDB fails with a typed StorageError and no unhandled rejection', async () => {
  const repo = new DraftRepository({ indexedDB: null });
  assert.equal(repo.available, false);
  await assert.rejects(repo.listDrafts(), (error) => error instanceof StorageError && error.code === 'unavailable');
  await assert.rejects(repo.saveDraft('meme', { state: {} }), (error) => error instanceof StorageError && error.code === 'unavailable');
  await assert.rejects(repo.putMedia('img', new Blob(['x'])), (error) => error instanceof StorageError && error.code === 'unavailable');
  await assert.rejects(repo.clearAll(), (error) => error instanceof StorageError && error.code === 'unavailable');
  await repo.close();
});

test('IndexedDB quota failure simulation: autosave reports the quota error, keeps edits, and retry persists', async () => {
  const { repo } = makeRepository();
  const statuses = [];
  const manager = new AutosaveManager({
    save: (toolId, payload) => repo.saveDraft(toolId, payload),
  });
  const session = manager.create({
    toolId: 'meme',
    debounceMs: 500,
    onStatus: (event) => statuses.push({ status: event.status, code: event.code }),
  });

  // Simulate a quota error at the IndexedDB transaction boundary for the next write.
  const db = await repo._db();
  const realTransaction = db.transaction.bind(db);
  let failNextWrite = true;
  const simulatedQuotaError = quotaError();
  db.transaction = (storeNames, mode, ...rest) => {
    if (mode === 'readwrite' && failNextWrite) {
      failNextWrite = false;
      return {
        objectStore() {
          return {
            put() { throw simulatedQuotaError; },
          };
        },
        abort() {},
        addEventListener() {},
      };
    }
    return realTransaction(storeNames, mode, ...rest);
  };

  session.schedule({ state: { topText: 'Quota test' } });
  assert.equal(await session.flush(), false);
  assert.equal(session.state, 'error');
  assert.equal(session.hasUnsavedChanges(), true);
  assert.deepEqual(statuses.at(-1), { status: 'error', code: 'quota' });
  assert.equal(await repo.getDraft('meme'), null, 'nothing was persisted by the failed write');

  // The failed snapshot is retained. A retry uses the working transaction again.
  assert.equal(await session.flush(), true);
  assert.equal(session.state, 'saved');
  assert.equal(session.hasUnsavedChanges(), false);
  const saved = await repo.getDraft('meme');
  assert.deepEqual(saved.payload, { state: { topText: 'Quota test' } });
  assert.equal((await manager.flushAll()).ok, true);
});
