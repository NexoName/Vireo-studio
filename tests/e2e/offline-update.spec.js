import test, { expect } from '@playwright/test';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStaticServer } from '../../scripts/serve.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

async function waitForController(page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  if (!(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)))) {
    await page.reload();
    await expect(page.locator('#main-content .page')).toBeVisible();
    await page.evaluate(() => navigator.serviceWorker.ready);
  }
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
}

test.describe('service worker: offline launch and updates', () => {
  test('offline launch works for home and a deep-linked tool after the first controlled load', async ({ page, context }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await page.goto('/');
    await expect(page.locator('#main-content .page[data-view="home"]')).toBeVisible();
    await waitForController(page);
    await expect(page.locator('#main-content .page[data-view="home"]')).toBeVisible();
    const cacheKeys = await page.evaluate(() => caches.keys());
    expect(cacheKeys).toEqual(['vireo-shell-v1.2.0']);

    await context.setOffline(true);
    try {
      await page.reload();
      await expect(page.locator('#main-content .page[data-view="home"]')).toBeVisible();
      await expect(page.locator('#category-list a')).toHaveCount(7);

      // Client-side navigation works offline.
      await page.locator('#category-list').getByRole('link', { name: 'Font Lab' }).click();
      await expect(page.locator('#tool-title-fontlab')).toBeVisible();

      // A hard navigation to a deep link is served from the cached app shell.
      await page.goto('/studio/post');
      await expect(page.locator('#tool-title-post')).toBeVisible();
      await expect(page.locator('#main-content .error-panel')).toHaveCount(0);

      // Offline export still works from the cached modules and canvas.
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Download PNG' }).click(),
      ]);
      expect(download.suggestedFilename()).toMatch(/^post-instagram-.*\.png$/);
      const bytes = await readFile(await download.path());
      expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    } finally {
      await context.setOffline(false);
    }
    expect(errors).toEqual([]);
  });

  test('a waiting update asks first, saves, then activates on demand and reloads', async ({ page }) => {
    const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'vireo-update-'));
    let server = null;
    try {
      await cp(projectRoot, tempRoot, {
        recursive: true,
        filter: (source) => {
          const relative = path.relative(projectRoot, source);
          if (!relative) return true;
          const first = relative.split(path.sep)[0];
          return !['node_modules', 'tests', 'test-results', 'playwright-report', '.git', '.playwright'].includes(first);
        },
      });
      server = await createStaticServer({ root: tempRoot, host: '127.0.0.1', port: 0 });
      const base = server.url;

      await page.goto(`${base}/`);
      await expect(page.locator('#main-content .page[data-view="home"]')).toBeVisible();
      await waitForController(page);
      await expect(page.locator('#main-content .page[data-view="home"]')).toBeVisible();
      expect(await page.evaluate(() => caches.keys())).toEqual(['vireo-shell-v1.2.0']);

      // Mark this document so we can prove the page did not reload before the user chose to update.
      await page.evaluate(() => { window.__vireoUpdateMarker = 'original-document'; });

      // Publish a new service worker version on the same origin.
      const swPath = path.join(tempRoot, 'sw.js');
      const swSource = await readFile(swPath, 'utf8');
      expect(swSource).toContain("CACHE_VERSION = 'v1.2.0'");
      await writeFile(swPath, swSource.replace("CACHE_VERSION = 'v1.2.0'", "CACHE_VERSION = 'v1.2.1'"), 'utf8');

      await page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        await registration.update();
      });
      await page.waitForFunction(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        return Boolean(registration?.waiting);
      });

      const updateToast = page.locator('#toast-polite .toast').filter({ hasText: 'A new version is ready' });
      await expect(updateToast).toBeVisible();
      await expect(updateToast.getByRole('button', { name: 'Update now' })).toBeVisible();
      // No forced activation while the user is working.
      expect(await page.evaluate(() => window.__vireoUpdateMarker)).toBe('original-document');
      expect(await page.evaluate(() => caches.keys())).toContain('vireo-shell-v1.2.0');

      await Promise.all([
        page.waitForNavigation({ waitUntil: 'load', timeout: 15_000 }),
        updateToast.getByRole('button', { name: 'Update now' }).click(),
      ]);
      await expect(page.locator('#main-content .page[data-view="home"]')).toBeVisible();
      expect(await page.evaluate(() => window.__vireoUpdateMarker)).toBeUndefined();
      await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
      const after = await page.evaluate(async () => ({
        keys: await caches.keys(),
        active: (await navigator.serviceWorker.getRegistration())?.active?.scriptURL ?? '',
      }));
      expect(after.keys).toEqual(['vireo-shell-v1.2.1']);
      expect(after.active).toMatch(/\/sw\.js$/);
      await expect(page.locator('#toast-polite .toast').filter({ hasText: 'A new version is ready' })).toHaveCount(0);
    } finally {
      if (server) await server.close();
      await rm(tempRoot, { recursive: true, force: true });
    }
  });
});
