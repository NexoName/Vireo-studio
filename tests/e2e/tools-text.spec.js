import test, { expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  gotoTool, mockClipboard, pngSignatureHex, setRange, waitForSaved, watchPageErrors,
} from './helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const samplePhoto = path.resolve(here, '..', '..', 'assets', 'icons', 'icon-512.png');

test.describe('Font Lab, Symbol Vault, Aura and Social Post Studio', () => {
  test('Font Lab transforms text, keeps punctuation, copies, saves, exports and resets with confirmation', async ({ page }) => {
    const errors = watchPageErrors(page);
    await mockClipboard(page);
    await gotoTool(page, 'fontlab');
    await expect(page.locator('#fontlab-credit')).not.toBeChecked();
    await expect(page.locator('canvas.preview-canvas')).toBeVisible();

    await page.locator('#fontlab-text').fill('Hello, World! 123');
    await page.locator('#fontlab-presets .chip[data-value="clean"]').click();
    const cleanPreview = await page.locator('#fontlab-preview').innerText();
    expect(cleanPreview).toContain('𝐇𝐞𝐥𝐥𝐨');
    expect(cleanPreview).toContain(',');
    expect(cleanPreview).toContain('!');
    expect(cleanPreview).toContain('𝟏𝟐𝟑');

    await page.locator('#fontlab-copy').click();
    await expect.poll(() => page.evaluate(() => window.__copied.at(-1))).toContain('𝐇𝐞𝐥𝐥𝐨');
    const cleanCopy = await page.evaluate(() => window.__copied.at(-1));
    expect(cleanCopy).toContain(',');
    expect(cleanCopy).toContain('!');
    expect(cleanCopy).not.toContain('Made with Vireo Studio');

    await setRange(page, '#fontlab-zalgo', 5);
    const zalgoPreview = await page.locator('#fontlab-preview').innerText();
    expect(zalgoPreview.length).toBeGreaterThan('Hello, World! 123'.length * 1.3);
    await page.locator('#fontlab-copy').click();
    await expect.poll(() => page.evaluate(() => window.__copied.at(-1))).toMatch(/[\u0300-\u036f]/);

    await waitForSaved(page);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download PNG' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^fontlab-card-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}\.png$/);
    const exported = await readFile(await download.path());
    expect(exported.subarray(0, 8).toString('hex')).toBe(pngSignatureHex());
    expect(exported.length).toBeGreaterThan(5_000);

    await page.reload();
    await expect(page.locator('#tool-title-fontlab')).toBeVisible();
    await expect(page.locator('#fontlab-text')).toHaveValue('Hello, World! 123');
    await expect(page.locator('#fontlab-zalgo')).toHaveValue('5');
    const restoredPreview = await page.locator('#fontlab-preview').innerText();
    expect(restoredPreview.length).toBeGreaterThan('Hello, World! 123'.length * 1.3);

    // Reset asks first; cancel keeps the draft, confirm restores defaults.
    await page.getByRole('button', { name: 'Reset studio' }).click();
    const dialog = page.locator('dialog.app-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Reset Font Lab?' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Keep my work' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('#fontlab-text')).toHaveValue('Hello, World! 123');

    await page.getByRole('button', { name: 'Reset studio' }).click();
    await page.locator('dialog.app-dialog').getByRole('button', { name: 'Reset studio' }).click();
    await expect(page.locator('#fontlab-text')).toHaveValue('The quick brown fox jumps over the lazy dog.');
    await expect(page.locator('#fontlab-zalgo')).toHaveValue('0');
    expect(errors).toEqual([]);
  });

  test('Symbol Vault copies invisible characters, formats bios, shares with fallback and restores drafts', async ({ page }) => {
    const errors = watchPageErrors(page);
    await mockClipboard(page);
    await gotoTool(page, 'symbols');
    await expect(page.locator('#symbols-modes .chip[data-value="invisible"]')).toHaveAttribute('aria-pressed', 'true');

    await page.locator('#symbols-char').selectOption('zwj');
    await setRange(page, '#symbols-count', 4);
    await expect(page.locator('#symbols-invisible-output')).toHaveValue('\u200D\u200D\u200D\u200D');
    await expect(page.locator('#symbols-invisible-meta')).toContainText('4 characters');
    await expect(page.locator('#symbols-invisible-meta')).toContainText('Zero width joiner');
    await page.locator('#symbols-invisible-copy').click();
    await expect.poll(() => page.evaluate(() => window.__copied.at(-1))).toBe('\u200D\u200D\u200D\u200D');

    await page.locator('#symbols-modes .chip[data-value="bio"]').click();
    await page.locator('#symbols-bio-input').fill('designer, maker & friend!\nbased online');
    await page.locator('#symbols-bio-style .chip[data-value="smallCaps"]').click();
    const bioPreview = await page.locator('#symbols-bio-preview').inputValue();
    expect(bioPreview).toContain('ᴅᴇꜱɪɢɴᴇʀ, ᴍᴀᴋᴇʀ & ꜰʀɪᴇɴᴅ!');
    expect(bioPreview).toContain('\n');
    expect(bioPreview).toContain('ʙᴀꜱᴇᴅ ᴏɴʟɪɴᴇ');
    expect(await page.locator('#symbols-bio-meta').innerText()).toMatch(/\d+ characters in the formatted bio/);

    await page.locator('#symbols-bio-copy').click();
    await expect.poll(() => page.evaluate(() => window.__copied.at(-1))).toContain('ᴅᴇꜱɪɢɴᴇʀ, ᴍᴀᴋᴇʀ & ꜰʀɪᴇɴᴅ!');
    expect(await page.evaluate(() => window.__copied.at(-1))).not.toContain('Made with Vireo Studio');

    await page.locator('label[for="symbols-credit"]').click();
    await expect(page.locator('#symbols-credit')).toBeChecked();
    await page.locator('#symbols-bio-copy').click();
    await expect.poll(() => page.evaluate(() => window.__copied.at(-1))).toContain('Made with Vireo Studio');

    const beforeShare = await page.evaluate(() => window.__copied.length);
    await page.locator('#symbols-share').click();
    await expect(page.locator('#toast-polite .toast').filter({ hasText: 'Sharing is not supported here' })).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.__copied.length)).toBeGreaterThan(beforeShare);

    await waitForSaved(page);
    await page.reload();
    await expect(page.locator('#tool-title-symbols')).toBeVisible();
    await expect(page.locator('#symbols-modes .chip[data-value="bio"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#symbols-bio-input')).toHaveValue('designer, maker & friend!\nbased online');
    await expect(page.locator('#symbols-bio-preview')).toHaveValue(/ᴅᴇꜱɪɢɴᴇʀ/);

    await page.locator('#symbols-modes .chip[data-value="vault"]').click();
    expect(await page.locator('.symbol-button').count()).toBeGreaterThan(30);
    await page.locator('.symbol-button[data-symbol="♡"]').click();
    await expect.poll(() => page.evaluate(() => window.__copied.at(-1))).toBe('♡');
    expect(errors).toEqual([]);
  });

  test('Aura Receipt generates a deterministic reading, re-rolls, exports a card PNG and restores the draft', async ({ page }) => {
    const errors = watchPageErrors(page);
    await gotoTool(page, 'aura');
    await expect(page.locator('canvas.preview-canvas')).toBeVisible();
    await expect(page.locator('#aura-seed-note')).toContainText('seed #0000');

    await page.locator('#aura-subject').fill('Maya');
    await page.locator('#aura-vibes .chip[data-value="chaotic"]').click();
    await page.locator('#aura-intention').fill('ship the thing');
    const summaryBefore = await page.locator('#aura-summary').innerText();
    expect(summaryBefore).toMatch(/^Maya: .+ · \d+% Chaotic energy\./);
    expect(summaryBefore).toContain('Lucky number');

    await page.locator('#aura-reroll').click();
    await expect(page.locator('#aura-seed-note')).toContainText('seed #0001');
    const summaryAfter = await page.locator('#aura-summary').innerText();
    expect(summaryAfter).not.toBe(summaryBefore);
    expect(summaryAfter).toMatch(/^Maya: /);

    await page.locator('#aura-formats .chip[data-value="card"]').click();
    await expect(page.locator('#aura-meta')).toContainText('Aura Card · 1080 × 1350 px');
    await expect(page.locator('#aura-theme-field')).toBeHidden();

    await waitForSaved(page);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download PNG' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^aura-card-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}\.png$/);
    const exported = await readFile(await download.path());
    expect(exported.subarray(0, 8).toString('hex')).toBe(pngSignatureHex());
    expect(exported.length).toBeGreaterThan(7_000);

    await page.reload();
    await expect(page.locator('#tool-title-aura')).toBeVisible();
    await expect(page.locator('#aura-subject')).toHaveValue('Maya');
    await expect(page.locator('#aura-intention')).toHaveValue('ship the thing');
    await expect(page.locator('#aura-formats .chip[data-value="card"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#aura-meta')).toContainText('Aura Card');
    expect(await page.locator('#aura-summary').innerText()).toBe(summaryAfter);
    expect(errors).toEqual([]);
  });

  test('Social Post Studio wraps captions, validates uploads, exports PNG and restores photo and text', async ({ page }) => {
    const errors = watchPageErrors(page);
    const photo = await readFile(samplePhoto);
    await gotoTool(page, 'post');
    await expect(page.locator('#post-credit')).not.toBeChecked();
    await expect(page.locator('canvas.preview-canvas')).toBeVisible();

    const longCaption = 'A long caption with wrapping and emoji 👨‍👩‍👧‍👦 that should wrap across several lines and end with an ellipsis when it runs out of room on the card. Keep going to fill the last line.';
    await page.locator('#post-name').fill('Vireo Test');
    await page.locator('#post-handle').fill('@vireo.test');
    await page.locator('#post-text').fill(longCaption);
    await page.locator('#post-platforms .chip[data-value="x"]').click();
    await expect(page.locator('#post-meta')).toContainText('X mock · 1080 × 1080 px');

    await page.locator('#post-photo-input').setInputFiles({ name: 'post-photo.png', mimeType: 'image/png', buffer: photo });
    await expect(page.locator('#post-photo-meta')).toContainText('post-photo.png');
    await expect(page.locator('#post-photo-meta')).toContainText('512×512 px');
    await expect(page.locator('#post-photo-meta')).toContainText('Stored on this device');
    await waitForSaved(page);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download PNG' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^post-x-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}\.png$/);
    const exported = await readFile(await download.path());
    expect(exported.subarray(0, 8).toString('hex')).toBe(pngSignatureHex());
    expect(exported.length).toBeGreaterThan(4_000);

    await page.reload();
    await expect(page.locator('#tool-title-post')).toBeVisible();
    await expect(page.locator('#post-name')).toHaveValue('Vireo Test');
    await expect(page.locator('#post-handle')).toHaveValue('@vireo.test');
    await expect(page.locator('#post-text')).toHaveValue(longCaption);
    await expect(page.locator('#post-platforms .chip[data-value="x"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#post-photo-meta')).toContainText('post-photo.png');
    await expect(page.locator('#post-photo-meta')).toContainText('512×512 px');

    // Corrupt image is rejected with a useful message and the stored photo stays.
    await page.locator('#post-photo-input').setInputFiles({
      name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('this is not an image'),
    });
    await expect(page.locator('#toast-assertive .toast').filter({ hasText: 'Photo not added' }).first()).toBeVisible();
    await expect(page.locator('#post-photo-meta')).toContainText('post-photo.png');

    // Oversized image is rejected before storage or decoding.
    await page.locator('#post-photo-input').setInputFiles({
      name: 'too-big.png', mimeType: 'image/png', buffer: Buffer.alloc(12 * 1024 * 1024 + 1),
    });
    const sizeToast = page.locator('#toast-assertive .toast').filter({ hasText: 'larger than 12 MB' }).first();
    await expect(sizeToast).toBeVisible();
    await expect(page.locator('#post-photo-meta')).toContainText('post-photo.png');

    await page.locator('#post-photo-remove').click();
    await expect(page.locator('#post-photo-meta')).not.toContainText('post-photo.png');
    await waitForSaved(page);
    expect(errors).toEqual([]);
  });
});
