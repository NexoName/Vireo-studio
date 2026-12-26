/* Vireo Studio service worker: offline app shell, navigation fallback and explicit updates. */
const CACHE_VERSION = 'v1.2.0';
const CACHE_PREFIX = 'vireo-shell-';
const CACHE_NAME = `${CACHE_PREFIX}${CACHE_VERSION}`;

const PRECACHE = [
  '/index.html',
  '/offline.html',
  '/manifest.webmanifest',
  '/css/main.css',
  '/css/tokens.css',
  '/css/base.css',
  '/css/layout.css',
  '/css/components.css',
  '/css/studio.css',
  '/css/tools.css',
  '/css/offline.css',
  '/js/theme-boot.js',
  '/js/app.js',
  '/js/core/routes.js',
  '/js/core/router.js',
  '/js/core/settings.js',
  '/js/core/tool-registry.js',
  '/js/core/tool-lifecycle.js',
  '/js/core/meta.js',
  '/js/config/site.js',
  '/js/data/constants.js',
  '/js/data/errors.js',
  '/js/data/settings-schema.js',
  '/js/data/migrations.js',
  '/js/data/local-store.js',
  '/js/data/autosave.js',
  '/js/data/idb.js',
  '/js/data/drafts.js',
  '/js/ui/dom.js',
  '/js/ui/icons.js',
  '/js/ui/toast.js',
  '/js/ui/dialog.js',
  '/js/ui/copy-dialog.js',
  '/js/ui/error-boundary.js',
  '/js/ui/theme.js',
  '/js/ui/ads.js',
  '/js/ui/save-status.js',
  '/js/utils/capabilities.js',
  '/js/utils/text.js',
  '/js/utils/random.js',
  '/js/utils/unicode.js',
  '/js/utils/layers.js',
  '/js/utils/history.js',
  '/js/utils/canvas.js',
  '/js/utils/media.js',
  '/js/utils/export.js',
  '/js/utils/share.js',
  '/js/utils/clipboard.js',
  '/js/utils/format.js',
  '/js/pwa/updates.js',
  '/js/pwa/register.js',
  '/js/pwa/install.js',
  '/js/views/home.js',
  '/js/views/settings.js',
  '/js/views/privacy.js',
  '/js/views/not-found.js',
  '/js/tools/shared/controls.js',
  '/js/tools/shared/text-tool.js',
  '/js/tools/shared/studio-kit.js',
  '/js/tools/shared/credit.js',
  '/js/tools/shared/pixel-ops.js',
  '/js/tools/shared/pixel-client.js',
  '/js/workers/pixel-worker.js',
  '/js/tools/fontlab/state.js',
  '/js/tools/fontlab/render.js',
  '/js/tools/fontlab/index.js',
  '/js/tools/symbols/state.js',
  '/js/tools/symbols/render.js',
  '/js/tools/symbols/index.js',
  '/js/tools/aura/state.js',
  '/js/tools/aura/render.js',
  '/js/tools/aura/index.js',
  '/js/tools/post/state.js',
  '/js/tools/post/render.js',
  '/js/tools/post/index.js',
  '/js/tools/chat/state.js',
  '/js/tools/chat/render.js',
  '/js/tools/chat/index.js',
  '/js/tools/fried/state.js',
  '/js/tools/fried/render.js',
  '/js/tools/fried/index.js',
  '/js/tools/motion/state.js',
  '/js/tools/motion/render.js',
  '/js/tools/motion/index.js',
  '/assets/icons/icon.svg',
  '/assets/icons/icon-192.png',
  '/assets/icons/icon-512.png',
  '/assets/icons/icon-maskable-512.png',
  '/assets/icons/apple-touch-icon.png',
  '/assets/icons/favicon-32.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const requests = PRECACHE.map((url) => new Request(url, { cache: 'reload' }));
    await cache.addAll(requests);
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    await self.clients.claim();
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
        .map((key) => caches.delete(key)),
    );
  })());
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (data && typeof data === 'object' && data.type === 'SKIP_WAITING') {
    // Only the page may request activation, and only after its autosave flush succeeds.
    self.skipWaiting();
  }
});

async function handleNavigation(request) {
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      const cache = await caches.open(CACHE_NAME);
      cache.put('/index.html', response.clone()).catch(() => {});
    }
    return response;
  } catch (error) {
    const cache = await caches.open(CACHE_NAME);
    const cachedShell = await cache.match('/index.html');
    if (cachedShell) return cachedShell;
    const offline = await cache.match('/offline.html');
    if (offline) return offline;
    return new Response(
      '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline</title><body style="background:#000;color:#fff;font-family:system-ui;padding:2rem"><h1>Vireo Studio is offline</h1><p>Open this page while online once, then it will work offline.</p></body></html>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
    );
  }
}

async function handleAsset(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response && response.ok && response.type === 'basic') {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (error) {
    return new Response('', { status: 504, statusText: 'Offline and not cached' });
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === '/sw.js') return;
  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request));
    return;
  }
  event.respondWith(handleAsset(request));
});
