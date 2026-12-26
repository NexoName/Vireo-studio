function getGlobal(name, scope) {
  try {
    return scope?.[name] ?? globalThis[name];
  } catch {
    return undefined;
  }
}

/**
 * Check whether the runtime can share files, without assuming it.
 * Some browsers expose navigator.share but not navigator.canShare, and some
 * canShare implementations reject image files.
 */
export function supportsFileShare(navigatorLike, FileCtor) {
  try {
    if (!navigatorLike || typeof navigatorLike.share !== 'function') return false;
    if (typeof navigatorLike.canShare !== 'function') return false;
    const FileClass = FileCtor ?? getGlobal('File');
    if (typeof FileClass !== 'function') return false;
    const probe = new FileClass(['vireo'], 'vireo-share-probe.png', { type: 'image/png' });
    return navigatorLike.canShare({ files: [probe] }) === true;
  } catch {
    return false;
  }
}

export function supportsClipboardWrite(navigatorLike) {
  try {
    return Boolean(navigatorLike?.clipboard && typeof navigatorLike.clipboard.writeText === 'function');
  } catch {
    return false;
  }
}

function hasLocalStorage(scope) {
  try {
    const storage = scope?.localStorage ?? globalThis.localStorage;
    if (!storage) return false;
    const probe = '__vireo_capability_probe__';
    storage.setItem(probe, '1');
    storage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}

/**
 * Feature-detect browser APIs used by the studio. Never throws.
 */
export function detectCapabilities({
  navigator: navigatorLike = getGlobal('navigator'),
  window: windowLike = getGlobal('window'),
  document: documentLike = getGlobal('document'),
  File: FileCtor,
  scope = globalThis,
} = {}) {
  const urlApi = windowLike?.URL ?? getGlobal('URL', scope);
  const doc = documentLike ?? scope?.document;
  const hasDocument = Boolean(doc && typeof doc.createElement === 'function');

  return {
    share: typeof navigatorLike?.share === 'function',
    fileShare: supportsFileShare(navigatorLike, FileCtor),
    clipboardWrite: supportsClipboardWrite(navigatorLike),
    serviceWorker: Boolean(navigatorLike?.serviceWorker && typeof navigatorLike.serviceWorker.register === 'function'),
    indexedDB: Boolean(getGlobal('indexedDB', scope)),
    localStorage: hasLocalStorage(scope),
    canvas: hasDocument && typeof doc.createElement('canvas')?.getContext === 'function',
    offscreenCanvas: typeof getGlobal('OffscreenCanvas', scope) === 'function',
    imageBitmap: typeof getGlobal('createImageBitmap', scope) === 'function',
    download: hasDocument && Boolean(urlApi && typeof urlApi.createObjectURL === 'function'),
  };
}

export function describeCapabilities(capabilities) {
  return [
    { key: 'shareFiles', label: 'Image sharing', available: Boolean(capabilities.fileShare) },
    { key: 'clipboardWrite', label: 'Clipboard', available: Boolean(capabilities.clipboardWrite) },
    { key: 'serviceWorker', label: 'Offline app shell', available: Boolean(capabilities.serviceWorker) },
    { key: 'indexedDB', label: 'Draft storage', available: Boolean(capabilities.indexedDB) },
    { key: 'localStorage', label: 'Settings storage', available: Boolean(capabilities.localStorage) },
  ];
}
