/**
 * Update coordinator for the service worker.
 *
 * It never activates a waiting worker on its own. "Update now" first flushes all
 * autosave channels. If any save fails, activation is cancelled and the user is
 * told that the update was paused. The user can retry or dismiss the update.
 */
export function createUpdateCoordinator({
  serviceWorker,
  autosave = null,
  notify = () => {},
  reload = () => {},
  setTimeout: setTimeoutFn = (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: clearTimeoutFn = (id) => globalThis.clearTimeout(id),
  timeoutMs = 3000,
  onError = null,
} = {}) {
  const controller = new AbortController();
  const { signal } = controller;
  const announced = new WeakSet();
  let registration = null;
  let waitingWorker = null;
  let updateRequested = false;
  let fallbackTimer = null;
  let disposed = false;

  function announce(worker) {
    if (disposed || !worker || announced.has(worker)) return;
    if (!serviceWorker?.controller) return;
    announced.add(worker);
    waitingWorker = worker;
    notify({
      type: 'update',
      title: 'A new version is ready',
      message: 'Your work is saved automatically. Update now to restart with the newest version.',
      actionLabel: 'Update now',
      dismissLabel: 'Update later',
      onAction: applyUpdate,
    });
  }

  function onUpdateFound() {
    if (disposed || !registration) return;
    const installing = registration.installing;
    if (!installing) return;
    installing.addEventListener('statechange', () => {
      if (installing.state === 'installed') announce(installing);
    }, { signal });
  }

  function attach(reg) {
    if (disposed || !reg) return;
    registration = reg;
    if (typeof reg.addEventListener === 'function') reg.addEventListener('updatefound', onUpdateFound, { signal });
    if (reg.waiting) announce(reg.waiting);
  }

  async function applyUpdate() {
    if (disposed) return false;

    let result = { ok: true, failures: [] };
    try {
      if (autosave && typeof autosave.flushAll === 'function') result = await autosave.flushAll();
    } catch {
      result = { ok: false, failures: ['unknown'] };
    }
    if (!result?.ok) {
      notify({
        type: 'error',
        title: 'Update paused',
        message: 'Your latest edits could not be saved. Free up local storage, then choose Update now again. The update was not applied.',
      });
      return false;
    }

    const worker = waitingWorker ?? registration?.waiting ?? null;
    if (!worker) return false;

    updateRequested = true;
    try {
      worker.postMessage({ type: 'SKIP_WAITING' });
    } catch (error) {
      updateRequested = false;
      try { onError?.(error); } catch { /* ignore */ }
      notify({
        type: 'error',
        title: 'Update could not start',
        message: 'Reload the page, then try the update again.',
      });
      return false;
    }

    if (updateRequested) {
      fallbackTimer = setTimeoutFn(() => {
        fallbackTimer = null;
        if (!updateRequested) return;
        updateRequested = false;
        try { reload(); } catch { /* page unload handles it */ }
      }, timeoutMs);
    }
    return true;
  }

  function handleControllerChange() {
    if (disposed || !updateRequested) return;
    updateRequested = false;
    if (fallbackTimer !== null) {
      clearTimeoutFn(fallbackTimer);
      fallbackTimer = null;
    }
    try { reload(); } catch { /* page unload handles it */ }
  }

  if (serviceWorker && typeof serviceWorker.addEventListener === 'function') {
    serviceWorker.addEventListener('controllerchange', handleControllerChange, { signal });
  }

  return {
    attach,
    applyUpdate,
    handleControllerChange,
    get hasWaitingUpdate() { return waitingWorker !== null; },
    destroy() {
      if (disposed) return;
      disposed = true;
      controller.abort();
      if (fallbackTimer !== null) {
        clearTimeoutFn(fallbackTimer);
        fallbackTimer = null;
      }
    },
  };
}
