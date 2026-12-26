import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE_URL, normalizeSiteUrl, resolveSiteOrigin } from '../../js/config/site.js';
import { applyDocumentMeta, buildRouteMeta, HOME_DESCRIPTION, HOME_TITLE, OG_IMAGE_PATH } from '../../js/core/meta.js';
import { listTools } from '../../js/core/tool-registry.js';
import { buildRobots, buildSitemap, resolveSeoOrigin, sitemapPaths } from '../../scripts/seo.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function fakeDocument() {
  const elements = new Map();
  let title = '';
  const head = {
    children: [],
    append(child) {
      this.children.push(child);
      const selector = child.tagName === 'LINK' ? `link[rel="${child.attrs.rel}"]` : child.attrs.name ? `meta[name="${child.attrs.name}"]` : `meta[property="${child.attrs.property}"]`;
      elements.set(selector, child);
    },
  };
  return {
    get title() { return title; },
    set title(value) { title = value; },
    head,
    createElement(tagName) {
      const element = {
        tagName: tagName.toUpperCase(),
        attrs: {},
        setAttribute(key, value) { this.attrs[key] = String(value); },
        getAttribute(key) { return this.attrs[key]; },
      };
      return element;
    },
    querySelector(selector) { return elements.get(selector) ?? null; },
    elements,
  };
}

test('site URL configuration accepts only http(s) origins', () => {
  assert.equal(normalizeSiteUrl(''), '');
  assert.equal(normalizeSiteUrl('not a url'), '');
  assert.equal(normalizeSiteUrl('javascript:alert(1)'), '');
  assert.equal(normalizeSiteUrl('ftp://example.com'), '');
  assert.equal(normalizeSiteUrl('https://studio.example.com/path?x=1'), 'https://studio.example.com');
  assert.equal(normalizeSiteUrl('http://localhost:3000/'), 'http://localhost:3000');
  assert.equal(resolveSiteOrigin({ configured: '', location: { origin: 'https://live.example.com' } }), 'https://live.example.com');
  assert.equal(resolveSiteOrigin({ configured: 'https://configured.example.com', location: { origin: 'https://live.example.com' } }), 'https://configured.example.com');
  assert.equal(resolveSiteOrigin({ configured: '', location: { origin: 'null' } }), '');
});

test('route metadata is per tool, uses noindex for private or missing pages, and never exposes user text', () => {
  const home = buildRouteMeta({ name: 'home', path: '/' }, { siteUrl: 'https://example.test' });
  assert.equal(home.title, HOME_TITLE);
  assert.equal(home.description, HOME_DESCRIPTION);
  assert.equal(home.robots, 'index,follow');
  assert.equal(home.canonical, 'https://example.test/');
  assert.equal(home.image, `https://example.test${OG_IMAGE_PATH}`);

  const tool = buildRouteMeta({ name: 'tool', toolId: 'motion', path: '/studio/motion' }, { siteUrl: '', location: { origin: 'https://live.test' } });
  const motion = listTools().find((entry) => entry.id === 'motion');
  assert.equal(tool.title, 'Video Caption Maker · Vireo Studio');
  assert.equal(tool.description, motion.description);
  assert.equal(tool.canonical, 'https://live.test/studio/motion');
  assert.equal(tool.robots, 'index,follow');

  const settings = buildRouteMeta({ name: 'settings', path: '/settings' }, { siteUrl: 'https://example.test' });
  assert.equal(settings.robots, 'noindex,nofollow');

  const missing = buildRouteMeta({ name: 'tool', toolId: 'unknown', path: '/studio/unknown' }, { siteUrl: 'https://example.test' });
  assert.equal(missing.robots, 'noindex,nofollow');
  assert.match(missing.title, /Page not found/);

  const notFound = buildRouteMeta({ name: 'not-found', path: '/whatever?x=<script>' }, { siteUrl: 'https://example.test' });
  assert.equal(notFound.robots, 'noindex,nofollow');

  const privacy = buildRouteMeta({ name: 'privacy', path: '/privacy' }, { siteUrl: 'https://example.test' });
  assert.equal(privacy.robots, 'index,follow');
});

test('applyDocumentMeta updates existing and missing head tags without markup injection', () => {
  const doc = fakeDocument();
  const meta = applyDocumentMeta(doc, { name: 'tool', toolId: 'fontlab', path: '/studio/fontlab' }, {
    siteUrl: 'https://example.test',
    location: { origin: 'https://live.test' },
  });
  assert.equal(doc.title, 'Font Lab · Vireo Studio');
  assert.equal(meta.canonical, 'https://example.test/studio/fontlab');
  assert.equal(doc.querySelector('meta[name="description"]').getAttribute('content'), meta.description);
  assert.equal(doc.querySelector('meta[name="robots"]').getAttribute('content'), 'index,follow');
  assert.equal(doc.querySelector('meta[property="og:title"]').getAttribute('content'), 'Font Lab · Vireo Studio');
  assert.equal(doc.querySelector('meta[property="og:url"]').getAttribute('content'), 'https://example.test/studio/fontlab');
  assert.equal(doc.querySelector('meta[property="og:image"]').getAttribute('content'), `https://example.test${OG_IMAGE_PATH}`);
  assert.equal(doc.querySelector('meta[name="twitter:card"]').getAttribute('content'), 'summary');
  assert.equal(doc.querySelector('link[rel="canonical"]').getAttribute('href'), 'https://example.test/studio/fontlab');

  applyDocumentMeta(doc, { name: 'not-found', path: '/nope' }, { siteUrl: 'https://example.test' });
  assert.equal(doc.querySelector('meta[name="robots"]').getAttribute('content'), 'noindex,nofollow');
  assert.equal(doc.querySelector('meta[property="og:url"]').getAttribute('content'), 'https://example.test/nope');
});

test('index.html exposes description, robots, canonical, Open Graph and Twitter cards', async () => {
  const html = await readFile(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /<html lang="en" data-theme="dark" data-performance="high">/);
  assert.match(html, /<title>Vireo Studio · Local-first social media and meme studio<\/title>/);
  assert.match(html, /<meta name="description" content="[^"]{60,}">/);
  assert.match(html, /<meta name="robots" content="index,follow">/);
  assert.match(html, /<link rel="canonical" href="\/">/);
  assert.match(html, /<meta property="og:type" content="website">/);
  assert.match(html, /<meta property="og:site_name" content="Vireo Studio">/);
  assert.match(html, /<meta property="og:title" content="[^"]+">/);
  assert.match(html, /<meta property="og:description" content="[^"]+">/);
  assert.match(html, /<meta property="og:url" content="\/">/);
  assert.match(html, /<meta property="og:image" content="\/assets\/icons\/icon-512\.png">/);
  assert.match(html, /<meta name="twitter:card" content="summary">/);
  assert.match(html, /<meta name="twitter:title" content="[^"]+">/);
  assert.match(html, /<meta name="twitter:description" content="[^"]+">/);
  assert.match(html, /<meta name="twitter:image" content="\/assets\/icons\/icon-512\.png">/);
  for (const key of ['og:title', 'og:description', 'twitter:title', 'twitter:description']) {
    assert.equal((html.match(new RegExp(`(?:property|name)="${key}"`, 'g')) ?? []).length, 1, `${key} should appear once`);
  }
});

test('robots.txt and sitemap.xml exist, list public routes and exclude private pages', async () => {
  const robots = await readFile(path.join(root, 'robots.txt'), 'utf8');
  assert.match(robots, /^User-agent: \*$/m);
  assert.match(robots, /^Allow: \/$/m);
  assert.match(robots, /^Disallow: \/settings$/m);
  assert.match(robots, /^Sitemap: https?:\/\/.+\/sitemap\.xml$/m);

  const sitemapText = await readFile(path.join(root, 'sitemap.xml'), 'utf8');
  assert.match(sitemapText, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(sitemapText, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  assert.match(sitemapText, /<\/urlset>\s*$/);

  const paths = sitemapPaths();
  assert.equal(new Set(paths).size, paths.length);
  assert.ok(paths.includes('/'));
  assert.ok(paths.includes('/privacy'));
  assert.ok(!paths.includes('/settings'));
  for (const tool of listTools()) {
    assert.ok(paths.includes(`/studio/${tool.id}`), `sitemap should include /studio/${tool.id}`);
  }
  const locs = [...sitemapText.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  assert.equal(locs.length, paths.length);
  for (const loc of locs) {
    assert.match(loc, /^https?:\/\//, 'sitemap URLs must be absolute');
    assert.ok(!loc.endsWith('/settings'));
  }
  const configuredOrigin = resolveSeoOrigin({ env: {}, configured: SITE_URL });
  assert.match(sitemapText, new RegExp(`<loc>${configuredOrigin.origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/</loc>`));
  assert.equal(robots, buildRobots(configuredOrigin.origin));
  assert.equal(sitemapText, buildSitemap(configuredOrigin.origin));
});

test('seo builder prefers environment, then config, then documented local default', () => {
  assert.deepEqual(resolveSeoOrigin({ env: { SITE_URL: 'https://env.example.com/' }, configured: 'https://cfg.example.com' }), { origin: 'https://env.example.com', source: 'env' });
  assert.deepEqual(resolveSeoOrigin({ env: {}, configured: 'https://cfg.example.com' }), { origin: 'https://cfg.example.com', source: 'config' });
  assert.deepEqual(resolveSeoOrigin({ env: { SITE_URL: 'javascript:bad' }, configured: '' }), { origin: 'http://localhost:3000', source: 'local-default' });
  const xml = buildSitemap('https://example.test');
  assert.match(xml, /<loc>https:\/\/example\.test\/studio\/fried<\/loc>/);
});
