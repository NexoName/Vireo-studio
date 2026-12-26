import { createUpdateCoordinator } from './updates.js';

/**
 * Register the service worker and wire the update flow. Registration failures are
 * contained so the app still works online without offline support.
 */
export async function registerServiceWorker({
  window: win = globalThis.window,
  autosave = null,
  notify = () => {},
  onError = null,
} = {}) {
  const container = win?.navigator?.serviceWorker;
  if (!container || typeof container.register !== 'function') {
    return { supported: false, registration: null, coordinator: null };
  }

  const coordinator = createUpdateCoordinator({
    serviceWorker: container,
    autosave,
    notify,
    reload: () => win.location.reload(),
    onError,
  });

  try {
    const registration = await container.register('/sw.js', { scope: '/', updateViaCache: 'none' });
    coordinator.attach(registration);
    return { supported: true, registration, coordinator };
  } catch (error) {
    coordinator.destroy();
    try { onError?.(error); } catch { /* diagnostics only */ }
    return { supported: false, registration: null, coordinator: null, error };
  }
}
