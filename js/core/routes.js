export function normalizePath(pathname) {
  let path = String(pathname ?? '/').split('#')[0].split('?')[0] || '/';
  if (!path.startsWith('/')) path = `/${path}`;
  path = path.replace(/\/{2,}/g, '/');
  if (path.length > 1) path = path.replace(/\/+$/, '');
  return path || '/';
}

export function toolPath(toolId) {
  return `/studio/${encodeURIComponent(String(toolId))}`;
}

const STATIC_ROUTES = Object.freeze({
  '/': 'home',
  '/settings': 'settings',
  '/privacy': 'privacy',
});

/**
 * Pure route resolver. Tool IDs are validated by the router against the registry.
 */
export function resolveRoute(pathname) {
  const path = normalizePath(pathname);
  if (Object.hasOwn(STATIC_ROUTES, path)) {
    return { name: STATIC_ROUTES[path], path };
  }
  const match = /^\/studio\/([a-z0-9-]+)$/.exec(path);
  if (match) {
    return { name: 'tool', path, toolId: match[1] };
  }
  return { name: 'not-found', path };
}
