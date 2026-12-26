import { DB_NAME, DB_VERSION, STORES } from './constants.js';
import { openDatabase, requestToPromise, runTransaction } from './idb.js';
import { migrateDraftRecord, DRAFT_VERSION } from './migrations.js';
import { StorageError, toStorageError } from './errors.js';

/**
 * IndexedDB draft and media repository.
 * Draft payloads are plain JSON-compatible objects. Media blobs live in their own store.
 */
export class DraftRepository {
  constructor({
    indexedDB = globalThis.indexedDB,
    dbName = DB_NAME,
    dbVersion = DB_VERSION,
    now = () => Date.now(),
  } = {}) {
    this._indexedDB = indexedDB;
    this._dbName = dbName;
    this._dbVersion = dbVersion;
    this._now = now;
    this._dbPromise = null;
  }

  get available() {
    return Boolean(this._indexedDB && typeof this._indexedDB.open === 'function');
  }

  async _db() {
    if (!this.available) {
      throw new StorageError('IndexedDB is not available in this browser.', { code: 'unavailable' });
    }
    if (!this._dbPromise) {
      this._dbPromise = openDatabase({
        indexedDB: this._indexedDB,
        name: this._dbName,
        version: this._dbVersion,
      }).catch((error) => {
        this._dbPromise = null;
        throw error;
      });
    }
    return this._dbPromise;
  }

  async _getAll(storeName) {
    const db = await this._db();
    return runTransaction(db, [storeName], 'readonly', (tx) => {
      const request = tx.objectStore(storeName).getAll();
      const holder = { value: [] };
      request.addEventListener('success', () => { holder.value = request.result; });
      return holder;
    }, 'Could not read local data.').then((holder) => holder.value);
  }

  async listDrafts() {
    try {
      const records = await this._getAll(STORES.DRAFTS);
      return records
        .map((record) => migrateDraftRecord(record))
        .filter(Boolean)
        .sort((a, b) => b.updatedAt - a.updatedAt);
    } catch (error) {
      throw toStorageError(error, 'Could not read local drafts.');
    }
  }

  async getDraft(toolId) {
    try {
      const db = await this._db();
      const raw = await new Promise((resolve, reject) => {
        let tx;
        try {
          tx = db.transaction([STORES.DRAFTS], 'readonly');
          const request = tx.objectStore(STORES.DRAFTS).get(toolId);
          request.addEventListener('success', () => resolve(request.result ?? null), { once: true });
          request.addEventListener('error', () => reject(toStorageError(request.error, 'Could not read the draft.')), { once: true });
          tx.addEventListener('abort', () => reject(toStorageError(tx.error, 'Could not read the draft.')), { once: true });
        } catch (error) {
          reject(toStorageError(error, 'Could not read the draft.'));
        }
      });
      return raw ? migrateDraftRecord(raw) : null;
    } catch (error) {
      throw toStorageError(error, 'Could not read the draft.');
    }
  }

  async saveDraft(toolId, payload) {
    try {
      const db = await this._db();
      const record = {
        toolId,
        payload,
        updatedAt: this._now(),
        version: DRAFT_VERSION,
      };
      await runTransaction(db, [STORES.DRAFTS], 'readwrite', (tx) => {
        tx.objectStore(STORES.DRAFTS).put(record);
      }, 'Could not save the draft.');
      return record;
    } catch (error) {
      throw toStorageError(error, 'Could not save the draft.');
    }
  }

  async deleteDraft(toolId) {
    try {
      const db = await this._db();
      await runTransaction(db, [STORES.DRAFTS], 'readwrite', (tx) => {
        tx.objectStore(STORES.DRAFTS).delete(toolId);
      }, 'Could not delete the draft.');
    } catch (error) {
      throw toStorageError(error, 'Could not delete the draft.');
    }
  }

  async getMedia(id) {
    if (!id) return null;
    try {
      const db = await this._db();
      const record = await new Promise((resolve, reject) => {
        try {
          const tx = db.transaction([STORES.MEDIA], 'readonly');
          const request = tx.objectStore(STORES.MEDIA).get(id);
          request.addEventListener('success', () => resolve(request.result ?? null), { once: true });
          request.addEventListener('error', () => reject(toStorageError(request.error, 'Could not read the image.')), { once: true });
          tx.addEventListener('abort', () => reject(toStorageError(tx.error, 'Could not read the image.')), { once: true });
        } catch (error) {
          reject(toStorageError(error, 'Could not read the image.'));
        }
      });
      return record?.blob ?? null;
    } catch (error) {
      throw toStorageError(error, 'Could not read the image.');
    }
  }

  async putMedia(id, blob) {
    try {
      const db = await this._db();
      await runTransaction(db, [STORES.MEDIA], 'readwrite', (tx) => {
        tx.objectStore(STORES.MEDIA).put({ id, blob, createdAt: this._now() });
      }, 'Could not save the image.');
      return id;
    } catch (error) {
      throw toStorageError(error, 'Could not save the image.');
    }
  }

  async deleteMedia(id) {
    if (!id) return;
    try {
      const db = await this._db();
      await runTransaction(db, [STORES.MEDIA], 'readwrite', (tx) => {
        tx.objectStore(STORES.MEDIA).delete(id);
      }, 'Could not remove the image.');
    } catch (error) {
      throw toStorageError(error, 'Could not remove the image.');
    }
  }

  async clearAll() {
    try {
      const db = await this._db();
      await runTransaction(db, [STORES.DRAFTS, STORES.MEDIA], 'readwrite', (tx) => {
        tx.objectStore(STORES.DRAFTS).clear();
        tx.objectStore(STORES.MEDIA).clear();
      }, 'Could not clear local data.');
    } catch (error) {
      throw toStorageError(error, 'Could not clear local data.');
    }
  }

  async close() {
    if (!this._dbPromise) return;
    try {
      const db = await this._dbPromise;
      db.close();
    } catch {
      // Opening may have failed; nothing to close.
    }
    this._dbPromise = null;
  }
}

export { requestToPromise };
