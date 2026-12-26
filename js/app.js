import { h } from './ui/dom.js';
import { icon } from './ui/icons.js';
import { showToast } from './ui/toast.js';
import { showManualCopyDialog } from './ui/copy-dialog.js';
import { confirmDialog } from './ui/dialog.js';
import { applyDocumentMeta } from './core/meta.js';
import { createErrorPanel, installGlobalErrorHandlers } from './ui/error-boundary.js';
import { initTheme } from './ui/theme.js';
import { initAdSlots } from './ui/ads.js';
import { SettingsStore } from './core/settings.js';
import { Router } from './core/router.js';
import { toolPath } from './core/routes.js';
import { getTool, listTools } from './core/tool-registry.js';
import { mountTool } from './core/tool-lifecycle.js';
import { DraftRepository } from './data/drafts.js';
import { AutosaveManager } from './data/autosave.js';
import { detectCapabilities } from './utils/capabilities.js';
import { registerServiceWorker } from './pwa/register.js';
import { initInstallPrompt } from './pwa/install.js';
import { createHomeView } from './views/home.js';
import { createSettingsView } from './views/settings.js';
import { createPrivacyView } from './views/privacy.js';
import { renderNotFound } from './views/not-found.js';

function routeLabel(route) {
  if (route.name === 'home') return 'Home';
  if (route.name === 'tool') {
    const entry = getTool(route.toolId);
    return entry?.name ?? 'Studio';
  }
  if (route.name === 'settings') return 'Settings';
  if (route.name === 'privacy') return 'Privacy and about';
  return 'Page not found';
}

function notifyFromServiceWorker(notification = {}) {
  const isUpdate = notification.type === 'update';
  const isError = notification.type === 'error';
  return showToast({
    type: isError ? 'error' : 'info',
    title: notification.title ?? 'Update',
    message: notification.message ?? '',
    duration: Number.isFinite(notification.duration) ? notification.duration : (isUpdate || isError ? 0 : 5000),
    dismissLabel: notification.dismissLabel ?? 'Dismiss notification',
    action: notification.actionLabel
      ? { label: notification.actionLabel, onClick: notification.onAction }
      : null,
  });
}

/**
 * Boot the application. Everything is wired here so tests can import pure modules
 * without starting the UI.
 */
export async function bootApp({
  window: win = globalThis.window,
  document: doc = globalThis.document,
} = {}) {
  const outlet = doc.getElementById('main-content');
  if (!outlet) throw new Error('The main content region is missing.');

  const settings = new SettingsStore();
  const theme = initTheme(settings, { window: win, document: doc });
  const adSlots = initAdSlots(settings, { document: doc });

  const drafts = new DraftRepository({ indexedDB: win.indexedDB ?? globalThis.indexedDB });
  const autosave = new AutosaveManager({
    save: (toolId, payload) => drafts.saveDraft(toolId, payload),
  });

  const capabilities = detectCapabilities({
    window: win,
    document: doc,
    navigator: win.navigator,
    scope: win,
  });

  const notify = (options = {}) => showToast(options);
  const copyFallback = (text, options = {}) => {
    showManualCopyDialog(text, { document: doc, ...options });
  };
  const confirm = (options = {}) => confirmDialog({ document: doc, ...options });

  // ---------- Navigation ----------
  const navList = doc.getElementById('category-list');
  function renderNavigation() {
    if (!navList) return;
    const items = listTools().map((entry) => {
      const link = h('a', {
        class: 'category-link',
        href: toolPath(entry.id),
        dataset: { route: '', tool: entry.id, navTool: entry.id },
      }, icon(entry.icon, { size: 18 }), h('span', { text: entry.name }));
      link.style.setProperty('--nav-accent', entry.accent);
      return h('li', null, link);
    });
    navList.replaceChildren(...items);
  }
  renderNavigation();

  const headerSettingsLink = doc.getElementById('header-settings-link');
  const announcer = doc.getElementById('route-announcer');

  function updateActiveNavigation(route) {
    if (navList) {
      for (const link of navList.querySelectorAll('a[data-tool]')) {
        if (route.name === 'tool' && link.dataset.tool === route.toolId) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
      }
    }
    if (headerSettingsLink) {
      if (route.name === 'settings') headerSettingsLink.setAttribute('aria-current', 'page');
      else headerSettingsLink.removeAttribute('aria-current');
    }
  }

  function showToolLoading(route) {
    const entry = getTool(route.toolId);
    outlet.replaceChildren(h('div', { class: 'tool-loading', attrs: { role: 'status', 'aria-live': 'polite' } },
      h('div', { class: 'tool-loading__card' },
        h('span', { class: 'spinner', attrs: { 'aria-hidden': 'true' } }),
        h('p', { class: 'tool-loading__title', text: `Opening ${entry?.name ?? 'studio'}…` }),
        h('p', { class: 'tool-loading__hint', text: 'Loading only the pieces this studio needs.' }))));
  }

  // ---------- Router ----------
  const router = new Router({
    window: win,
    outlet,
    registry: { get: getTool, list: listTools },
    autosave,
    views: {
      home: createHomeView({ drafts }),
      settings: createSettingsView({
        settings,
        drafts,
        notify,
        onCleared: () => { win.location.assign('/'); },
      }),
      privacy: createPrivacyView({ capabilities }),
      'not-found': renderNotFound,
    },
    mountTool,
    createToolContext: ({ entry, signal, navigate }) => ({
      root: outlet,
      tool: entry,
      signal,
      navigate,
      settings,
      drafts,
      autosave,
      notify,
      copyFallback,
      confirm,
      capabilities,
    }),
    onLoading: showToolLoading,
    onFlushError: () => {
      notify({
        type: 'error',
        title: 'Latest changes not saved',
        message: 'A draft could not be saved before leaving. Local storage may be full. Reopen the studio and press Retry save.',
      });
    },
    onError: () => {
      // View-level failures are shown by the error panel; destroy failures must not break navigation.
    },
    renderError: (error, route) => {
      const entry = route.name === 'tool' ? getTool(route.toolId) : null;
      const title = route.name === 'tool'
        ? `${entry?.name ?? 'This studio'} could not open`
        : 'This page could not open';
      return createErrorPanel({
        document: doc,
        title,
        message: route.name === 'tool'
          ? 'The studio module did not load correctly. Check your connection for the first visit, then try again. Your saved drafts are still on this device.'
          : 'Something went wrong while loading this screen. Your saved drafts are still on this device.',
        onRetry: () => { void router.reload(); },
      });
    },
    onRouteChange: (route, options = {}) => {
      updateActiveNavigation(route);
      const label = routeLabel(route);
      applyDocumentMeta(doc, route, { location: win.location });
      if (announcer) announcer.textContent = `${label} page loaded`;
      if (!options.initial) {
        try { win.scrollTo({ top: 0, left: 0, behavior: 'auto' }); } catch { /* scrolling is optional */ }
      }
      if (options.focus) {
        const heading = outlet.querySelector('h1');
        const target = heading ?? outlet;
        try { target.focus({ preventScroll: true }); } catch { try { target.focus(); } catch { /* best effort */ } }
      }
    },
  });

  installGlobalErrorHandlers({
    window: win,
    document: doc,
    notify: (options) => notify(options),
  });

  // Start both tasks without leaving a floating promise.
  const startPromise = router.start();
  const installButton = doc.getElementById('install-button');
  const install = initInstallPrompt({ window: win, button: installButton, notify });
  const serviceWorkerPromise = registerServiceWorker({
    window: win,
    autosave,
    notify: notifyFromServiceWorker,
  }).catch(() => null);

  await startPromise;

  return {
    router,
    settings,
    drafts,
    autosave,
    theme,
    adSlots,
    install,
    capabilities,
    serviceWorker: serviceWorkerPromise,
  };
}

if (typeof window !== 'undefined' && typeof document !== 'undefined' && document.getElementById('main-content')) {
  void bootApp().catch(() => {
    try {
      const outlet = document.getElementById('main-content');
      if (outlet) {
        outlet.replaceChildren(createErrorPanel({
          title: 'Vireo Studio could not start',
          message: 'Reload the page to try again. If this browser blocks local storage, the studio may not be able to start.',
          onRetry: () => window.location.reload(),
        }));
      }
    } catch {
      // Nothing else can be rendered safely.
    }
  });
}
