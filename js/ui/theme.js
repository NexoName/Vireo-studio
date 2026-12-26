const LIGHT_QUERY = '(prefers-color-scheme: light)';
const THEME_COLORS = Object.freeze({ dark: '#000000', light: '#f4efe6' });

function getLightQuery(windowLike) {
  try {
    return typeof windowLike?.matchMedia === 'function' ? windowLike.matchMedia(LIGHT_QUERY) : null;
  } catch {
    return null;
  }
}

export function resolveTheme(preference, windowLike = globalThis.window) {
  if (preference === 'dark' || preference === 'light') return preference;
  const query = getLightQuery(windowLike);
  return query?.matches ? 'light' : 'dark';
}

export function applyTheme(settings, {
  window: windowLike = globalThis.window,
  document: doc = globalThis.document,
} = {}) {
  if (!doc?.documentElement) return 'dark';
  const resolved = resolveTheme(settings?.theme, windowLike);
  doc.documentElement.dataset.theme = resolved;
  doc.documentElement.dataset.performance = settings?.lowPerformance ? 'low' : 'high';
  const meta = doc.getElementById?.('theme-color');
  if (meta) meta.setAttribute('content', THEME_COLORS[resolved] ?? THEME_COLORS.dark);
  return resolved;
}

/**
 * Keep data-theme and data-performance in sync with settings and the OS preference.
 */
export function initTheme(settingsStore, {
  window: windowLike = globalThis.window,
  document: doc = globalThis.document,
} = {}) {
  const controller = new AbortController();
  const { signal } = controller;
  const apply = () => applyTheme(settingsStore.get(), { window: windowLike, document: doc });
  apply();

  settingsStore.addEventListener('change', apply, { signal });
  const query = getLightQuery(windowLike);
  if (query) {
    if (typeof query.addEventListener === 'function') query.addEventListener('change', apply, { signal });
    else if (typeof query.addListener === 'function') query.addListener(apply);
  }

  return {
    apply,
    destroy() {
      controller.abort();
      if (query && typeof query.removeListener === 'function' && typeof query.addEventListener !== 'function') {
        query.removeListener(apply);
      }
    },
  };
}
