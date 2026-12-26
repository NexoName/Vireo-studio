/**
 * Install prompt wiring. The install button stays hidden until the browser fires
 * beforeinstallprompt, so there is never a dead control. Browsers without this
 * event (for example iOS Safari) use their own Add to Home Screen flow.
 */
export function initInstallPrompt({
  window: win = globalThis.window,
  button = null,
  notify = () => {},
} = {}) {
  if (!win || !button || typeof win.addEventListener !== 'function') {
    return { supported: false, destroy() {} };
  }

  const controller = new AbortController();
  const { signal } = controller;
  let deferredPrompt = null;

  const isStandalone = () => {
    try {
      if (win.navigator?.standalone === true) return true;
      return typeof win.matchMedia === 'function' && win.matchMedia('(display-mode: standalone)').matches;
    } catch {
      return false;
    }
  };

  const hideButton = () => {
    button.hidden = true;
  };

  if (isStandalone()) hideButton();

  win.addEventListener('beforeinstallprompt', (event) => {
    if (isStandalone()) return;
    event.preventDefault();
    deferredPrompt = event;
    button.hidden = false;
  }, { signal });

  win.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    hideButton();
    notify({
      type: 'success',
      title: 'Vireo Studio installed',
      message: 'Open it any time from your home screen or app list.',
    });
  }, { signal });

  button.addEventListener('click', async () => {
    if (!deferredPrompt || button.disabled) return;
    const promptEvent = deferredPrompt;
    button.disabled = true;
    try {
      await promptEvent.prompt();
      await promptEvent.userChoice;
    } catch {
      // The browser may withdraw the prompt if the app was installed elsewhere.
    } finally {
      deferredPrompt = null;
      button.disabled = false;
      hideButton();
    }
  }, { signal });

  return {
    supported: true,
    destroy() {
      controller.abort();
    },
  };
}
