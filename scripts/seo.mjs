import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE_URL, normalizeSiteUrl } from '../js/config/site.js';
import { listTools } from '../js/core/tool-registry.js';
import { toolPath } from '../js/core/routes.js';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCAL_DEFAULT = 'http://localhost:3000';

/** Resolve the origin for sitemap and robots: env override, config value, then local dev. */
export function resolveSeoOrigin({ env = process.env, configured = SITE_URL } = {}) {
  const fromEnv = normalizeSiteUrl(env?.SITE_URL ?? '');
  if (fromEnv) return { origin: fromEnv, source: 'env' };
  const fromConfig = normalizeSiteUrl(configured);
  if (fromConfig) return { origin: fromConfig, source: 'config' };
  return { origin: LOCAL_DEFAULT, source: 'local-default' };
}

export function sitemapPaths() {
  const tools = listTools();
  return ['/', ...tools.map((tool) => toolPath(tool.id)), '/privacy'];
}

function escapeXml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function buildSitemap(origin) {
  const urls = sitemapPaths()
    .map((item) => `  <url>\n    <loc>${escapeXml(`${origin}${item}`)}</loc>\n  </url>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

export function buildRobots(origin) {
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /settings',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  const { origin, source } = resolveSeoOrigin();
  if (source === 'local-default') {
    console.warn('Warning: SITE_URL is not configured. Writing sitemap.xml and robots.txt for the local default origin.');
    console.warn('Set SITE_URL (environment variable or js/config/site.js) to your production origin, then run npm run seo again.');
  }
  await writeFile(path.join(projectRoot, 'sitemap.xml'), buildSitemap(origin), 'utf8');
  await writeFile(path.join(projectRoot, 'robots.txt'), buildRobots(origin), 'utf8');
  console.log(`Wrote robots.txt and sitemap.xml for ${origin} (${source}).`);
  console.log(`Routes: ${sitemapPaths().length}.`);
}
