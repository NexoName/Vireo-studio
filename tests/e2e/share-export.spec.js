import test, { expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { gotoTool, pngSignatureHex, watchPageErrors } from './helpers.js';

test.describe('sharing fallbacks', () => {
  test('unsupported file sharing falls back to a PNG download and an explanation', async ({ page }) => {
    const errors = watchPageErrors(page);
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'share', { configurable: true, value: undefined });
      Object.defineProperty(Navigator.prototype, 'canShare', { configurable: true, value: undefined });
    });
    await gotoTool(page, 'post');
    await expect(page.locator('canvas.preview-canvas')).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Share image' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^post-instagram-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}\.png$/);
    const exported = await readFile(await download.path());
    expect(exported.subarray(0, 8).toString('hex')).toBe(pngSignatureHex());

    const toast = page.locator('#toast-polite .toast');
    await expect(toast).toContainText('File sharing is not supported here');
    await expect(toast).toContainText('saved instead');
    await expect(page.locator('#toast-assertive .toast')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('a blocked share sheet reports the block and downloads the file instead', async ({ page }) => {
    const errors = watchPageErrors(page);
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'share', {
        configurable: true,
        value: () => Promise.reject(new DOMException('Sharing is blocked', 'NotAllowedError')),
      });
      Object.defineProperty(Navigator.prototype, 'canShare', {
        configurable: true,
        value: () => true,
      });
    });
    await gotoTool(page, 'chat');
    await expect(page.locator('canvas.preview-canvas')).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Share image' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^chat-night-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}\.png$/);
    const exported = await readFile(await download.path());
    expect(exported.subarray(0, 8).toString('hex')).toBe(pngSignatureHex());
    expect(exported.length).toBeGreaterThan(3_000);

    const errorToast = page.locator('#toast-assertive .toast');
    await expect(errorToast).toContainText('Sharing was blocked');
    await expect(errorToast).toContainText('saved for you instead');
    expect(errors).toEqual([]);
  });
});
