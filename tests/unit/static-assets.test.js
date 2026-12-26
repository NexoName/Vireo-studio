import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listTools } from '../../js/core/tool-registry.js';
import { AD_SLOTS } from '../../js/ui/ads.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

async function walk(dir, results = []) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(full, results);
    else results.push(full);
  }
  return results;
}

async function runtimeFiles() {
  const jsFiles = (await walk(path.join(root, 'js'))).map((file) => `/${path.relative(root, file).split(path.sep).join('/')}`);
  const cssFiles = (await walk(path.join(root, 'css'))).map((file) => `/${path.relative(root, file).split(path.sep).join('/')}`);
  return [...jsFiles, ...cssFiles];
}

async function readSource(relativePath) {
  return readFile(path.join(root, relativePath), 'utf8');
}

test('service worker precache lists every runtime module and stylesheet, and all files exist', async () => {
  const sw = await readSource('sw.js');
  const block = /const PRECACHE = \[([\s\S]*?)\];/.exec(sw);
  assert.ok(block, 'PRECACHE array should exist');
  const precache = [...block[1].matchAll(/'([^']+)'/g)].map((match) => match[1]);
  assert.equal(new Set(precache).size, precache.length, 'precache entries must be unique');

  for (const entry of precache) {
    assert.equal(existsSync(path.join(root, entry.replace(/^\//, ''))), true, `missing precache file ${entry}`);
  }

  const runtime = await runtimeFiles();
  for (const file of runtime) {
    assert.equal(precache.includes(file), true, `${file} is not precached by sw.js`);
  }

  for (const required of ['/index.html', '/offline.html', '/manifest.webmanifest', '/assets/icons/icon-192.png', '/assets/icons/icon-512.png', '/assets/icons/icon-maskable-512.png']) {
    assert.equal(precache.includes(required), true, `${required} should be precached`);
  }
  assert.equal(precache.includes('/sw.js'), false, 'the worker script should not cache itself');
  assert.equal(precache.some((entry) => /^https?:/.test(entry)), false, 'no runtime CDN assets');
});

test('service worker never activates early and has offline fallbacks', async () => {
  const sw = await readSource('sw.js');
  assert.equal((sw.match(/self\.skipWaiting\(\)/g) ?? []).length, 1, 'skipWaiting must exist only in the message handler');
  assert.match(sw, /addEventListener\('message'[\s\S]*SKIP_WAITING[\s\S]*self\.skipWaiting\(\)/);
  assert.match(sw, /if \(response && response\.ok\)/);
  assert.match(sw, /catch \(error\)[\s\S]*cache\.match\('\/index\.html'\)/);
  assert.match(sw, /cache\.match\('\/offline\.html'\)/);
  assert.match(sw, /startsWith\(CACHE_PREFIX\)/);
});

test('PWA manifest is installable, local and points to real icons', async () => {
  const manifest = JSON.parse(await readSource('manifest.webmanifest'));
  assert.equal(manifest.name, 'Vireo Studio');
  assert.equal(manifest.short_name, 'Vireo');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.background_color, '#000000');
  assert.equal(manifest.theme_color, '#000000');
  assert.equal(manifest.lang, 'en');

  for (const size of ['192x192', '512x512']) {
    assert.ok(manifest.icons.some((icon) => icon.sizes === size && icon.type === 'image/png' && icon.purpose === 'any'), `missing ${size} any icon`);
  }
  assert.ok(manifest.icons.some((icon) => icon.purpose === 'maskable' && icon.sizes === '512x512'));
  for (const icon of manifest.icons) {
    assert.match(icon.src, /^\/assets\/icons\//);
    assert.equal(existsSync(path.join(root, icon.src.replace(/^\//, ''))), true, `missing manifest icon ${icon.src}`);
  }
  for (const shortcut of manifest.shortcuts ?? []) {
    assert.match(shortcut.url, /^\/studio\/[a-z]+$/);
    assert.ok(listTools().some((tool) => shortcut.url === `/studio/${tool.id}`), `unknown shortcut ${shortcut.url}`);
  }
  const png512 = await readFile(path.join(root, 'assets/icons/icon-512.png'));
  assert.equal(png512.subarray(1, 4).toString('ascii'), 'PNG', 'icon-512.png must be a real PNG');
  assert.deepEqual([png512.readUInt32BE(16), png512.readUInt32BE(20)], [512, 512]);
});

test('index.html contains semantic landmarks and every ad container exactly once, hidden by default', async () => {
  const html = await readSource('index.html');
  for (const id of ['main-content', 'category-nav', 'category-list', 'install-button', 'header-settings-link', 'toast-polite', 'toast-assertive', 'route-announcer']) {
    assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) ?? []).length, 1, `#${id} should exist once`);
  }
  for (const slot of AD_SLOTS) {
    const matches = html.match(new RegExp(`<aside id="${slot.id}"[^>]*>`, 'g')) ?? [];
    assert.equal(matches.length, 1, `${slot.id} should exist once`);
    assert.match(matches[0], /\bhidden\b/, `${slot.id} must be hidden by default`);
    assert.match(matches[0], /aria-hidden="true"/, `${slot.id} must start aria-hidden`);
    assert.match(matches[0], /aria-label="Advertisement"/);
  }
  assert.match(html, /<html lang="en" data-theme="dark"/);
  assert.match(html, /<a class="skip-link" href="#main-content">/);
  assert.match(html, /<main class="main-content" id="main-content" tabindex="-1">/);
  assert.match(html, /<nav class="category-nav" id="category-nav" aria-label="Creative tools">/);
  assert.match(html, /<link rel="manifest" href="\/manifest.webmanifest">/);
  assert.match(html, /<script type="module" src="\/js\/app\.js"><\/script>/);
  assert.match(html, /<script src="\/js\/theme-boot\.js"><\/script>/);
  assert.equal(/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), false, 'no inline scripts');
  assert.equal(/<style[\s>]/i.test(html), false, 'no inline style blocks');
  assert.equal(/\sstyle="/i.test(html), false, 'no inline style attributes in the shell');
});

test('every icon referenced by the shell, registry and scripts exists in the inline sprite', async () => {
  const html = await readSource('index.html');
  const symbols = new Set([...html.matchAll(/<symbol id="i-([a-z0-9-]+)"/g)].map((match) => match[1]));
  for (const tool of listTools()) {
    assert.equal(symbols.has(tool.icon), true, `missing sprite symbol for tool icon ${tool.icon}`);
  }
  for (const match of html.matchAll(/href="#i-([a-z0-9-]+)"/g)) {
    assert.equal(symbols.has(match[1]), true, `missing sprite symbol ${match[1]}`);
  }
  const files = (await walk(path.join(root, 'js'))).filter((file) => file.endsWith('.js'));
  for (const file of files) {
    const source = await readFile(file, 'utf8');
    for (const match of source.matchAll(/\bicon\(\s*'([a-z0-9-]+)'/g)) {
      assert.equal(symbols.has(match[1]), true, `missing sprite symbol ${match[1]} used in ${path.relative(root, file)}`);
    }
  }
});

test('runtime code avoids unsafe HTML sinks and external network URLs', async () => {
  const files = [...await runtimeFiles(), 'index.html', 'offline.html', 'manifest.webmanifest', 'sw.js', '_headers'];
  for (const relativePath of files) {
    const source = await readSource(relativePath);
    assert.doesNotMatch(source, /\.innerHTML\s*=|\.outerHTML\s*=|insertAdjacentHTML\s*\(|document\.write\s*\(/, `${relativePath} uses an unsafe HTML sink`);
    const withoutSvgNamespace = source.replaceAll('http://www.w3.org/2000/svg', '');
    assert.doesNotMatch(withoutSvgNamespace, /https?:\/\//, `${relativePath} contains an external URL`);
  }
});

test('deployment headers are present and restrictive, and Cloudflare SPA routing needs no redirects file', async () => {
  const headers = await readSource('_headers');
  assert.match(headers, /Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'/);
  assert.match(headers, /X-Content-Type-Options: nosniff/);
  assert.match(headers, /X-Frame-Options: DENY/);
  assert.match(headers, /frame-ancestors 'none'/);
  assert.match(headers, /object-src 'none'/);
  assert.match(headers, /\/sw\.js[\s\S]*Cache-Control: no-cache, no-store, must-revalidate/);
  assert.match(headers, /Service-Worker-Allowed: \//);
  assert.equal(existsSync(path.join(root, '_redirects')), false, 'Cloudflare Pages handles SPA fallback without a catch-all _redirects file');
  assert.equal(existsSync(path.join(root, '404.html')), false, 'a top-level 404.html would disable Cloudflare Pages automatic SPA fallback');
});

test('offline page is self-contained, local and accessible', async () => {
  const offline = await readSource('offline.html');
  assert.match(offline, /<html lang="en" data-theme="dark">/);
  assert.match(offline, /<main class="offline-card">/);
  assert.match(offline, /href="\/css\/offline\.css"/);
  assert.match(offline, /<a class="offline-button" href="\/">Try again<\/a>/);
  assert.equal(/<script/i.test(offline), false);
});
