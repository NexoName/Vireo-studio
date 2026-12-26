import test, { expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  generateTinyWebm, gotoTool, pngSignatureHex, setRange, waitForSaved, watchPageErrors,
} from './helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const samplePhoto = path.resolve(here, '..', '..', 'assets', 'icons', 'icon-512.png');

async function messageIds(page) {
  return page.locator('#chat-messages .chat-message-editor').evaluateAll((rows) => rows.map((row) => row.dataset.messageId));
}

test.describe('Chat Meme, Deep-Fried Meme Editor and Video Caption Maker', () => {
  test('Chat Meme keeps message IDs stable through edits, reordering and reload, then exports and resets', async ({ page }) => {
    const errors = watchPageErrors(page);
    await gotoTool(page, 'chat');
    await expect(page.locator('canvas.preview-canvas')).toBeVisible();
    await expect(page.locator('#chat-messages .chat-message-editor')).toHaveCount(4);
    expect(await messageIds(page)).toEqual(['msg_1', 'msg_2', 'msg_3', 'msg_4']);

    await page.getByRole('button', { name: 'Move message 2 up' }).click();
    expect(await messageIds(page)).toEqual(['msg_2', 'msg_1', 'msg_3', 'msg_4']);
    await expect(page.locator('#chat-messages .chat-message-editor').first().locator('textarea')).toHaveValue('the one with the fake chat maker?');

    const firstText = page.locator('#chat-messages .chat-message-editor').first().locator('textarea');
    await firstText.fill('edited first line');
    expect(await messageIds(page)).toEqual(['msg_2', 'msg_1', 'msg_3', 'msg_4']);

    await page.locator('#chat-add').click();
    await expect(page.locator('#chat-messages .chat-message-editor')).toHaveCount(5);
    expect(await messageIds(page)).toEqual(['msg_2', 'msg_1', 'msg_3', 'msg_4', 'msg_5']);
    const lastRow = page.locator('#chat-messages .chat-message-editor').last();
    await expect(lastRow.locator('textarea')).toHaveValue('New message');
    await lastRow.locator('textarea').fill('brand new line');
    await page.getByRole('button', { name: 'Delete message 5' }).click();
    await expect(page.locator('#chat-messages .chat-message-editor')).toHaveCount(4);
    expect(await messageIds(page)).toEqual(['msg_2', 'msg_1', 'msg_3', 'msg_4']);

    await page.locator('#chat-contact').fill('Alex');
    await page.locator('#chat-status').fill('last seen today');
    await page.locator('label[for="chat-typing"]').click();
    await expect(page.locator('#chat-typing')).toBeChecked();
    await waitForSaved(page);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download PNG' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^chat-night-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}\.png$/);
    const exported = await readFile(await download.path());
    expect(exported.subarray(0, 8).toString('hex')).toBe(pngSignatureHex());
    expect(exported.length).toBeGreaterThan(5_000);

    await page.reload();
    await expect(page.locator('#tool-title-chat')).toBeVisible();
    await expect(page.locator('#chat-contact')).toHaveValue('Alex');
    await expect(page.locator('#chat-status')).toHaveValue('last seen today');
    await expect(page.locator('#chat-typing')).toBeChecked();
    await expect(page.locator('#chat-messages .chat-message-editor')).toHaveCount(4);
    expect(await messageIds(page)).toEqual(['msg_2', 'msg_1', 'msg_3', 'msg_4']);
    await expect(page.locator('#chat-messages .chat-message-editor').first().locator('textarea')).toHaveValue('edited first line');

    // Reset asks first; cancel keeps the draft and confirm clears it.
    await page.getByRole('button', { name: 'Reset studio' }).click();
    const dialog = page.locator('dialog.app-dialog');
    await expect(dialog.getByRole('heading', { name: 'Reset Chat Meme Studio?' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Keep my chat' }).click();
    await expect(page.locator('#chat-contact')).toHaveValue('Alex');
    await page.getByRole('button', { name: 'Reset studio' }).click();
    await page.locator('dialog.app-dialog').getByRole('button', { name: 'Reset studio' }).click();
    await expect(page.locator('#chat-contact')).toHaveValue('Sam');
    await expect(page.locator('#chat-typing')).not.toBeChecked();
    expect(await messageIds(page)).toEqual(['msg_1', 'msg_2', 'msg_3', 'msg_4']);
    expect(errors).toEqual([]);
  });

  test('Deep-Fried Meme Editor nudges, drags, cancels pointers, undoes, deep-fries photos and exports', async ({ page }) => {
    const errors = watchPageErrors(page);
    await gotoTool(page, 'fried');
    await expect(page.locator('#fried-credit')).not.toBeChecked();
    await expect(page.locator('canvas.fried-preview-canvas')).toBeVisible();
    await expect(page.locator('#fried-layer-pos')).toContainText('x 50%');
    await expect(page.locator('#fried-layer-pos')).toContainText('y 13%');

    // Button nudges and undo/redo.
    await page.locator('#fried-nudge-right').click();
    await expect(page.locator('#fried-layer-pos')).toContainText('x 52%');
    await page.locator('#fried-undo').click();
    await expect(page.locator('#fried-layer-pos')).toContainText('x 50%');
    await page.locator('#fried-redo').click();
    await expect(page.locator('#fried-layer-pos')).toContainText('x 52%');
    await page.locator('#fried-undo').click();
    await expect(page.locator('#fried-layer-pos')).toContainText('x 50%');

    // Keyboard nudge while the preview is focused.
    await page.locator('canvas.fried-preview-canvas').focus();
    await page.keyboard.press('ArrowUp');
    await expect(page.locator('#fried-layer-pos')).toContainText('y 11%');

    // Pointer cancellation restores the position from before the drag.
    const beforeCancel = await page.locator('#fried-layer-pos').innerText();
    const duringCancel = await page.evaluate(() => {
      const canvas = document.querySelector('canvas.fried-preview-canvas');
      const rect = canvas.getBoundingClientRect();
      const x = rect.left + rect.width * 0.5;
      const y = rect.top + rect.height * 0.11;
      const fire = (type, dx, dy, buttons) => canvas.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, pointerId: 77, pointerType: 'mouse', isPrimary: true, button: 0, buttons, clientX: x + dx, clientY: y + dy,
      }));
      fire('pointerdown', 0, 0, 1);
      fire('pointermove', 32, 12, 1);
      const moved = document.querySelector('#fried-layer-pos').textContent;
      canvas.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 77, pointerType: 'mouse' }));
      return { moved, after: document.querySelector('#fried-layer-pos').textContent };
    });
    expect(duringCancel.moved).not.toBe(beforeCancel);
    expect(duringCancel.after).toBe(beforeCancel);

    // Real mouse drag on the layer. Scroll to the top so no sticky header covers the layer.
    await page.evaluate(() => window.scrollTo(0, 0));
    const parsePos = (text) => [...text.matchAll(/\d+/g)].map((match) => Number(match[0]));
    const beforeDrag = parsePos(await page.locator('#fried-layer-pos').innerText());
    const box = await page.locator('canvas.fried-preview-canvas').boundingBox();
    const startX = box.x + box.width * (beforeDrag[0] / 100);
    const startY = box.y + box.height * (beforeDrag[1] / 100);
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + Math.min(48, box.width * 0.12), startY + Math.min(24, box.height * 0.06), { steps: 6 });
    await page.mouse.up();
    const afterDrag = parsePos(await page.locator('#fried-layer-pos').innerText());
    expect(afterDrag[0]).toBeGreaterThan(beforeDrag[0]);
    expect(afterDrag[1]).toBeGreaterThan(beforeDrag[1]);
    const draggedPos = await page.locator('#fried-layer-pos').innerText();

    // Editing text creates history entries that undo and redo.
    const layerText = page.locator('#fried-layer-text');
    await layerText.fill('UNDO ME');
    await expect(page.locator('#fried-layers')).toContainText('UNDO ME');
    await page.locator('#fried-undo').click();
    await expect(page.locator('#fried-layers')).toContainText('WHEN THE CODE FINALLY');
    await page.locator('#fried-redo').click();
    await expect(page.locator('#fried-layers')).toContainText('UNDO ME');

    // Photo upload runs through the pixel worker (or main-thread fallback).
    await page.locator('#fried-photo-input').setInputFiles({ name: 'meme-photo.png', mimeType: 'image/png', buffer: await readFile(samplePhoto) });
    await expect(page.locator('#fried-photo-meta')).toContainText('meme-photo.png');
    await expect(page.locator('#fried-photo-meta')).toContainText('512×512 px');
    await expect(page.locator('#fried-processing')).toContainText('Preview fried', { timeout: 15_000 });
    await expect(page.locator('#fried-base-meta')).toContainText(/worker|main thread/);
    await expect(page.locator('#fried-meta')).toContainText('intensity 6.0');

    await setRange(page, '#fried-intensity', 8);
    await expect(page.locator('#fried-meta')).toContainText('intensity 8.0');
    await page.waitForTimeout(500);
    await expect(page.locator('#fried-processing')).toContainText('Preview fried', { timeout: 15_000 });
    await waitForSaved(page);

    await page.reload();
    await expect(page.locator('#tool-title-fried')).toBeVisible();
    await expect(page.locator('#fried-photo-meta')).toContainText('meme-photo.png');
    await expect(page.locator('#fried-photo-meta')).toContainText('512×512 px');
    await expect(page.locator('#fried-meta')).toContainText('intensity 8.0');
    await expect(page.locator('#fried-layer-pos')).toHaveText(draggedPos);
    await expect(page.locator('#fried-layers')).toContainText('UNDO ME');
    await expect(page.locator('#fried-processing')).toContainText('Preview fried', { timeout: 15_000 });

    // Corrupt replacement is rejected and the stored photo remains.
    await page.locator('#fried-photo-input').setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not an image') });
    await expect(page.locator('#toast-assertive .toast').filter({ hasText: 'Photo not added' }).first()).toBeVisible();
    await expect(page.locator('#fried-photo-meta')).toContainText('meme-photo.png');

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download PNG' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^fried-meme-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}\.png$/);
    const exported = await readFile(await download.path());
    expect(exported.subarray(0, 8).toString('hex')).toBe(pngSignatureHex());
    expect(exported.length).toBeGreaterThan(3_000);
    expect(errors).toEqual([]);
  });

  test('Video Caption Maker validates media, keys a still, rejects corrupt video and records a labelled silent clip', async ({ page }) => {
    const errors = watchPageErrors(page);
    await gotoTool(page, 'motion');
    await expect(page.locator('canvas.preview-canvas')).toBeVisible();

    // Empty state: export is blocked with an explanation.
    await page.getByRole('button', { name: 'Download PNG' }).click();
    await expect(page.locator('#toast-polite .toast').filter({ hasText: 'Add media first' })).toBeVisible();
    await expect(page.locator('#motion-processing')).toContainText('Add a video or GIF');

    // Still image with chroma key replacement.
    await page.locator('#motion-caption').fill('FIRST CAPTION');
    await page.locator('#motion-upload').setInputFiles({ name: 'still.png', mimeType: 'image/png', buffer: await readFile(samplePhoto) });
    await expect(page.locator('#motion-source-meta')).toContainText('still.png');
    await expect(page.locator('#motion-source-meta')).toContainText('Still image');
    await expect(page.locator('#motion-source-meta')).toContainText('512×512 px');
    await expect(page.locator('#motion-record')).toBeDisabled();
    await expect(page.locator('#motion-meta')).toContainText('512 × 512 px');

    await page.locator('label[for="motion-chroma"]').click();
    await expect(page.locator('#motion-chroma')).toBeChecked();
    await expect(page.locator('#motion-chroma-options')).toBeVisible();
    await page.locator('#motion-backgrounds .chip[data-value="sunset"]').click();
    await setRange(page, '#motion-tolerance', 0.4);
    await expect(page.locator('#motion-processing')).toContainText('Green-screen replacement runs on the');
    await expect(page.locator('#motion-pixel-meta')).toContainText(/Chroma key · (worker|main thread)/);
    await page.locator('#motion-caption-positions .chip[data-value="top"]').click();
    await waitForSaved(page);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download PNG' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^motion-still-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}\.png$/);
    const still = await readFile(await download.path());
    expect(still.subarray(0, 8).toString('hex')).toBe(pngSignatureHex());
    expect(still.length).toBeGreaterThan(2_000);

    // GIF is accepted only as a still first frame, with honest messaging.
    const tinyGif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64');
    await page.locator('#motion-upload').setInputFiles({ name: 'tiny.gif', mimeType: 'image/gif', buffer: tinyGif });
    await expect(page.locator('#motion-source-meta')).toContainText('GIF used as a still first frame');
    await expect(page.locator('#motion-source-meta')).toContainText('1×1 px');
    const gifToast = page.locator('#toast-polite .toast').filter({ hasText: 'GIF added as a still frame' });
    await expect(gifToast).toBeVisible();
    await expect(gifToast).toContainText('Animated GIF export is not available');
    await expect(page.locator('#motion-record')).toBeDisabled();
    await expect(page.locator('#motion-recording-format')).toContainText(/GIFs and stills export as PNG only|not available/i);
    await waitForSaved(page);

    // Corrupt video is rejected and the existing GIF stays loaded.
    await page.locator('#motion-upload').setInputFiles({ name: 'broken.mp4', mimeType: 'video/mp4', buffer: Buffer.from('not a real video stream') });
    await expect(page.locator('#toast-assertive .toast').filter({ hasText: 'Media not added' }).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('#motion-source-meta')).toContainText('tiny.gif');

    // Real video upload and recording.
    const clip = await generateTinyWebm(page);
    test.skip(!clip, 'This browser cannot generate a WebM clip for the recording test.');
    await page.locator('#motion-upload').setInputFiles({ name: 'tiny-clip.webm', mimeType: 'video/webm', buffer: clip.buffer });
    await expect(page.locator('#motion-source-meta')).toContainText('tiny-clip.webm');
    await expect(page.locator('#motion-source-meta')).toContainText('Video');
    await expect(page.locator('#motion-source-meta')).toContainText('160×90 px');
    await expect(page.locator('#motion-play')).toBeEnabled();
    await expect(page.locator('#motion-record')).toBeEnabled();

    const formatText = await page.locator('#motion-recording-format').innerText();
    const formatExt = /Recording format: (WEBM|MP4)/.exec(formatText)?.[1];
    expect(formatExt, `format line: ${formatText}`).toBeTruthy();
    expect(formatText).toContain('silent, no audio');

    await page.locator('#motion-record').click();
    await expect(page.locator('#motion-result')).toBeVisible({ timeout: 25_000 });
    const resultMeta = await page.locator('#motion-result-meta').innerText();
    const resultMatch = /^(motion-clip-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}\.(webm|mp4)) · (WEBM|MP4) · [\d.]+ MB · silent \(no audio track\)\.$/.exec(resultMeta);
    expect(resultMatch, `result meta: ${resultMeta}`).toBeTruthy();
    expect(resultMatch[2]).toBe(resultMatch[3].toLowerCase());
    expect(resultMatch[2].toUpperCase()).toBe(formatExt);

    const [videoDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#motion-download-video').click(),
    ]);
    expect(videoDownload.suggestedFilename()).toBe(resultMatch[1]);
    const videoBytes = await readFile(await videoDownload.path());
    expect(videoBytes.length).toBeGreaterThan(300);
    if (resultMatch[2] === 'webm') {
      expect(videoBytes.subarray(0, 4).toString('hex')).toBe('1a45dfa3');
    } else {
      expect(videoBytes.subarray(4, 8).toString('ascii')).toBe('ftyp');
    }
    expect(errors).toEqual([]);
  });
});
