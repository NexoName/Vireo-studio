import test, { expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gotoHome, gotoTool, gotoView, waitForSaved, watchPageErrors } from './helpers.js';

const samplePhoto = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'assets', 'icons', 'icon-512.png');

async function readSettings(page) {
  return page.evaluate(() => {
    const raw = window.localStorage.getItem('vireo.settings');
    return raw ? JSON.parse(raw) : null;
  });
}

test.describe('settings, themes, ads and local data', () => {
  test('theme preference persists and follows the system setting when chosen', async ({ page }) => {
    const errors = watchPageErrors(page);
    await page.emulateMedia({ colorScheme: 'dark' });
    await gotoView(page, '/settings', 'settings');

    await expect(page.locator('#theme-system')).toBeChecked();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('html')).toHaveAttribute('data-performance', 'high');
    await expect(page.locator('#setting-low-performance')).not.toBeChecked();
    await expect(page.locator('#setting-credit')).not.toBeChecked();
    await expect(page.locator('#setting-ads-enabled')).not.toBeChecked();
    await expect(page.locator('#setting-ads-top')).toBeDisabled();
    await expect(page.locator('#setting-ads-inline')).toBeDisabled();
    await expect(page.locator('#setting-ads-footer')).toBeDisabled();

    // System preference follows the OS while the page is open.
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await page.locator('label[for="theme-light"]').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('meta#theme-color')).toHaveAttribute('content', '#f4efe6');
    await page.reload();
    await expect(page.locator('#theme-light')).toBeChecked();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    expect((await readSettings(page)).data.theme).toBe('light');

    await page.locator('label[for="theme-dark"]').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('meta#theme-color')).toHaveAttribute('content', '#000000');
    await page.reload();
    await expect(page.locator('#theme-dark')).toBeChecked();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await page.locator('label[for="theme-system"]').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    expect(errors).toEqual([]);
  });

  test('low-performance mode and credit default persist and change behaviour', async ({ page }) => {
    const errors = watchPageErrors(page);
    await gotoView(page, '/settings', 'settings');
    await expect(page.locator('#setting-credit')).not.toBeChecked();

    await page.locator('label[for="setting-low-performance"]').click();
    await expect(page.locator('html')).toHaveAttribute('data-performance', 'low');
    await expect(page.locator('#setting-low-performance')).toBeChecked();
    const lowBackdrop = await page.locator('.app-header').evaluate((el) => getComputedStyle(el).backdropFilter);
    expect(lowBackdrop).toBe('none');
    const lowDuration = await page.locator('.settings-footnote').first().evaluate((el) => getComputedStyle(el).transitionDuration);
    expect(['0.001ms', '1e-06s', '0s']).toContain(lowDuration);
    expect((await readSettings(page)).data.lowPerformance).toBe(true);

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-performance', 'low');
    await expect(page.locator('#setting-low-performance')).toBeChecked();

    // A fresh draft uses the default credit setting (off).
    await gotoTool(page, 'post');
    await expect(page.locator('#post-credit')).not.toBeChecked();
    await page.locator('#post-text').fill('Draft with the credit tag off');
    await waitForSaved(page);

    // Turn the default on. Existing drafts keep their own choice; fresh drafts follow the new default.
    await gotoView(page, '/settings', 'settings');
    await page.locator('label[for="setting-credit"]').click();
    await expect(page.locator('#setting-credit')).toBeChecked();
    expect((await readSettings(page)).data.creditTag).toBe(true);

    await gotoTool(page, 'chat');
    await expect(page.locator('#chat-credit')).toBeChecked();
    await gotoTool(page, 'motion');
    await expect(page.locator('#motion-credit')).toBeChecked();
    await gotoTool(page, 'post');
    await expect(page.locator('#post-credit')).not.toBeChecked();
    expect(errors).toEqual([]);
  });

  test('reserved ad slots are hidden by default, can be enabled per slot, and persist', async ({ page }) => {
    const errors = watchPageErrors(page);
    await gotoHome(page);
    for (const slot of ['#ad-slot-top', '#ad-slot-inline', '#ad-slot-footer']) {
      await expect(page.locator(slot)).toBeHidden();
    }

    await gotoView(page, '/settings', 'settings');
    for (const slot of ['#ad-slot-top', '#ad-slot-inline', '#ad-slot-footer']) {
      await expect(page.locator(slot)).toBeHidden();
      await expect(page.locator(slot)).toHaveAttribute('aria-hidden', 'true');
      await expect(page.locator(slot)).toHaveAttribute('data-ad-state', 'disabled');
    }

    await page.locator('label[for="setting-ads-enabled"]').click();
    await expect(page.locator('#setting-ads-enabled')).toBeChecked();
    for (const slot of ['#ad-slot-top', '#ad-slot-inline', '#ad-slot-footer']) {
      await expect(page.locator(slot)).toBeVisible();
      await expect(page.locator(slot)).toHaveAttribute('aria-hidden', 'false');
      await expect(page.locator(slot)).toHaveAttribute('data-ad-state', 'reserved');
      await expect(page.locator(slot)).toContainText('Advertisement');
    }
    await expect(page.locator('#setting-ads-inline')).toBeEnabled();
    const stored = await readSettings(page);
    expect(stored.data.ads).toEqual({ enabled: true, slots: { top: true, inline: true, footer: true } });

    await page.locator('label[for="setting-ads-inline"]').click();
    await expect(page.locator('#ad-slot-inline')).toBeHidden();
    await expect(page.locator('#ad-slot-top')).toBeVisible();
    await expect(page.locator('#ad-slot-footer')).toBeVisible();

    await page.reload();
    await expect(page.locator('#setting-ads-enabled')).toBeChecked();
    await expect(page.locator('#setting-ads-inline')).not.toBeChecked();
    await expect(page.locator('#ad-slot-inline')).toBeHidden();
    await expect(page.locator('#ad-slot-top')).toBeVisible();
    await expect(page.locator('#ad-slot-footer')).toBeVisible();
    await gotoHome(page);
    await expect(page.locator('#ad-slot-top')).toBeVisible();
    await expect(page.locator('#ad-slot-inline')).toBeHidden();
    await expect(page.locator('#ad-slot-footer')).toBeVisible();

    await gotoView(page, '/settings', 'settings');
    await page.locator('label[for="setting-ads-enabled"]').click();
    for (const slot of ['#ad-slot-top', '#ad-slot-inline', '#ad-slot-footer']) {
      await expect(page.locator(slot)).toBeHidden();
      await expect(page.locator(slot)).toHaveAttribute('aria-hidden', 'true');
    }
    await expect(page.locator('#setting-ads-top')).toBeDisabled();
    expect((await readSettings(page)).data.ads.enabled).toBe(false);
    expect(errors).toEqual([]);
  });

  test('delete all local data clears drafts, photos and settings after confirmation', async ({ page }) => {
    const errors = watchPageErrors(page);
    await gotoTool(page, 'fontlab');
    await page.locator('#fontlab-text').fill('Draft to delete');
    await expect(page.locator('.save-status').first()).toHaveAttribute('data-state', 'saved', { timeout: 10_000 });

    await gotoTool(page, 'fried');
    await page.locator('#fried-photo-input').setInputFiles({
      name: 'keep-out.png',
      mimeType: 'image/png',
      buffer: await readFile(samplePhoto),
    });
    await expect(page.locator('#fried-photo-meta')).toContainText('keep-out.png');
    await expect(page.locator('#fried-photo-meta')).toContainText('512×512 px');
    await expect(page.locator('.save-status').first()).toHaveAttribute('data-state', 'saved', { timeout: 10_000 });

    await gotoView(page, '/settings', 'settings');
    await expect(page.locator('#settings-draft-count')).toHaveText('2');
    await page.locator('label[for="setting-low-performance"]').click();
    await expect(page.locator('html')).toHaveAttribute('data-performance', 'low');

    await page.locator('#clear-data-button').click();
    const dialog = page.locator('dialog.app-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Delete all local data?' })).toBeVisible();
    await expect(dialog).toContainText('cannot be undone');

    // Cancel keeps the data.
    await dialog.getByRole('button', { name: 'Keep my data' }).click();
    await expect(page.locator('dialog.app-dialog')).toHaveCount(0);
    expect(await page.locator('#settings-draft-count').textContent()).toBe('2');
    expect(await page.evaluate(() => document.documentElement.dataset.performance)).toBe('low');

    await page.locator('#clear-data-button').click();
    const confirmDialog = page.locator('dialog.app-dialog');
    await Promise.all([
      page.waitForURL((url) => new URL(url).pathname === '/'),
      confirmDialog.getByRole('button', { name: 'Delete everything' }).click(),
    ]);
    await expect(page.locator('#main-content .page[data-view="home"]')).toBeVisible();
    await expect(page.locator('#recent-drafts-body')).toContainText('Nothing saved yet');

    const dbCount = await page.evaluate(() => new Promise((resolve, reject) => {
      const request = indexedDB.open('vireo-studio');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        try {
          const tx = db.transaction(['drafts', 'media'], 'readonly');
          const drafts = tx.objectStore('drafts').count();
          const media = tx.objectStore('media').count();
          tx.addEventListener('complete', () => {
            db.close();
            resolve({ drafts: drafts.result, media: media.result });
          });
          tx.addEventListener('error', () => reject(tx.error));
        } catch (error) {
          reject(error);
        }
      };
    }));
    expect(dbCount).toEqual({ drafts: 0, media: 0 });

    await gotoView(page, '/settings', 'settings');
    await expect(page.locator('#settings-draft-count')).toHaveText('0');
    await expect(page.locator('#theme-system')).toBeChecked();
    await expect(page.locator('#setting-low-performance')).not.toBeChecked();
    await expect(page.locator('#setting-credit')).not.toBeChecked();
    await expect(page.locator('#setting-ads-enabled')).not.toBeChecked();
    await expect(page.locator('html')).toHaveAttribute('data-performance', 'high');
    const stored = await readSettings(page);
    expect(stored.data).toEqual({
      theme: 'system',
      lowPerformance: false,
      creditTag: false,
      ads: { enabled: false, slots: { top: true, inline: true, footer: true } },
    });
    expect(errors).toEqual([]);
  });
});
