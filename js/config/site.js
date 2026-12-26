/**
 * Public site configuration.
 *
 * Set SITE_URL to the production origin (for example your Cloudflare Pages
 * project origin, with no trailing slash) before a public release. Leave it
 * empty to use the current browser origin for canonical, Open Graph and Twitter
 * URLs. The `npm run seo` script uses the same value for robots.txt and
 * sitemap.xml.
 */
export const SITE_URL = '';

/** Accept only a bare http(s) origin. Returns an empty string for anything else. */
export function normalizeSiteUrl(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
    return url.origin;
  } catch {
    return '';
  }
}

/**
 * Pick the origin used for absolute metadata links: the configured site URL
 * first, then the current page origin. Returns an empty string when neither is
 * a valid http(s) origin.
 */
export function resolveSiteOrigin({ configured = SITE_URL, location } = {}) {
  const normalized = normalizeSiteUrl(configured);
  if (normalized) return normalized;
  return normalizeSiteUrl(location?.origin ?? '');
}
