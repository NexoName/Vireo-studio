import { DB_NAME, DB_VERSION, STORES } from './constants.js';
import { StorageError, toStorageError } from './errors.js';

function requestToPromise(request, fallbackMessage) {
  return new Promise((resolve, reject) => {
    request.addEventListener('success', () => resolve(request.result), { once: true });
    request.addEventListener('error', () => reject(toStorageError(request.error, fallbackMessage)), { once: true });
  });
}

function runTransaction(db, storeNames, mode, work, fallbackMessage) {
  return new Promise((resolve, reject) => {
    let tx;
    try {
      tx = db.transaction(storeNames, mode);
    } catch (error) {
      reject(toStorageError(error, fallbackMessage));
      return;
    }
    let result;
    let settled = false;
    const fail = (error) => {
      if (settled) return;
      settled = true;
      reject(toStorageError(error || tx.error, fallbackMessage));
    };
    tx.addEventListener('complete', () => {
      if (settled) return;
      settled = true;
      resolve(result);
    });
    tx.addEventListener('abort', () => fail(tx.error));
    tx.addEventListener('error', () => fail(tx.error));
    try {
      result = work(tx);
    } catch (error) {
      try { tx.abort(); } catch { /* already aborted */ }
      fail(error);
    }
  });
}

export function upgradeDatabase(db) {
  if (!db.objectStoreNames.contains(STORES.DRAFTS)) {
    const drafts = db.createObjectStore(STORES.DRAFTS, { keyPath: 'toolId' });
    drafts.createIndex('updatedAt', 'updatedAt', { unique: false });
  }
  if (!db.objectStoreNames.contains(STORES.MEDIA)) {
    db.createObjectStore(STORES.MEDIA, { keyPath: 'id' });
  }
}

export function openDatabase({
  indexedDB = globalThis.indexedDB,
  name = DB_NAME,
  version = DB_VERSION,
} = {}) {
  return new Promise((resolve, reject) => {
    if (!indexedDB || typeof indexedDB.open !== 'function') {
      reject(new StorageError('IndexedDB is not available in this browser.', { code: 'unavailable' }));
      return;
    }
    let request;
    try {
      request = indexedDB.open(name, version);
    } catch (error) {
      reject(toStorageError(error, 'Could not open local storage.'));
      return;
    }
    let finished = false;
    request.addEventListener('upgradeneeded', () => {
      try {
        upgradeDatabase(request.result);
      } catch (error) {
        finished = true;
        try { request.transaction?.abort(); } catch { /* ignore */ }
        reject(toStorageError(error, 'Could not prepare local storage.'));
      }
    });
    request.addEventListener('success', () => {
      if (finished) return;
      finished = true;
      const db = request.result;
      db.addEventListener('versionchange', () => db.close());
      resolve(db);
    });
    request.addEventListener('error', () => {
      if (finished) return;
      finished = true;
      reject(toStorageError(request.error, 'Could not open local storage.'));
    });
    request.addEventListener('blocked', () => {
      if (finished) return;
      finished = true;
      reject(new StorageError('Local storage is open in another tab.', { code: 'blocked' }));
    });
  });
}

export { requestToPromise, runTransaction };
