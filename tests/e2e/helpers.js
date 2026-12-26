import { expect } from '@playwright/test';

export const TOOLS = [
  { id: 'fontlab', name: 'Font Lab' },
  { id: 'symbols', name: 'Symbol Vault' },
  { id: 'aura', name: 'Aura Receipt' },
  { id: 'post', name: 'Social Post Studio' },
  { id: 'chat', name: 'Chat Meme' },
  { id: 'fried', name: 'Deep-Fried Meme Editor' },
  { id: 'motion', name: 'Video Caption Maker' },
];

/** Collect page errors and console errors so tests can assert a clean run. */
export function watchPageErrors(page) {
  const errors = [];
  page.on('pageerror', (error) => {
    errors.push(`pageerror: ${error.message}`);
  });
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}

export async function gotoHome(page) {
  await page.goto('/');
  await expect(page.locator('#main-content .page[data-view="home"]')).toBeVisible();
  await expect(page.locator('#category-list a')).toHaveCount(TOOLS.length);
}

export async function gotoTool(page, id) {
  await page.goto(`/studio/${id}`);
  await expect(page.locator(`#main-content .page[data-tool="${id}"]`)).toBeVisible();
  await expect(page.locator(`#tool-title-${id}`)).toBeVisible();
}

export async function gotoView(page, path, view) {
  await page.goto(path);
  await expect(page.locator(`#main-content .page[data-view="${view}"]`)).toBeVisible();
}

export async function waitForSaved(page) {
  await expect(page.locator('.save-status').first()).toHaveAttribute('data-state', 'saved', { timeout: 10_000 });
}

export async function assertNoHorizontalOverflow(page) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    innerWidth: window.innerWidth,
  }));
  expect(metrics.scrollWidth, `document overflow: ${JSON.stringify(metrics)}`).toBeLessThanOrEqual(metrics.clientWidth + 1);
  expect(metrics.innerWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
}

export function pngSignatureHex() {
  return '89504e470d0a1a0a';
}

/** Capture clipboard writes without needing real clipboard permissions. */
export async function mockClipboard(page) {
  await page.addInitScript(() => {
    window.__copied = [];
    Object.defineProperty(Navigator.prototype, 'share', { configurable: true, value: undefined });
    Object.defineProperty(Navigator.prototype, 'canShare', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text) => { window.__copied.push(String(text)); } },
    });
  });
}

export async function setRange(page, selector, value) {
  await page.locator(selector).evaluate((element, nextValue) => {
    element.value = String(nextValue);
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

/** Generate a short real WebM clip in the page using MediaRecorder. */
export async function generateTinyWebm(page) {
  const result = await page.evaluate(async () => {
    if (typeof MediaRecorder !== 'function') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 90;
    const ctx = canvas.getContext('2d');
    if (!ctx || typeof canvas.captureStream !== 'function') return null;
    const mime = ['video/webm;codecs=vp8', 'video/webm;codecs=vp9', 'video/webm'].find((item) => MediaRecorder.isTypeSupported(item));
    if (!mime) return null;
    const stream = canvas.captureStream(15);
    const recorder = new MediaRecorder(stream, { mimeType: mime });
    const chunks = [];
    recorder.ondataavailable = (event) => { if (event.data && event.data.size > 0) chunks.push(event.data); };
    const stopped = new Promise((resolve) => { recorder.onstop = resolve; });
    recorder.start();
    const started = performance.now();
    await new Promise((resolve) => {
      const timer = setInterval(() => {
        const elapsed = performance.now() - started;
        ctx.fillStyle = `hsl(${Math.round(elapsed / 4) % 360}, 70%, 50%)`;
        ctx.fillRect(0, 0, 160, 90);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(40, 30, 80, 30);
        if (elapsed > 650) {
          clearInterval(timer);
          resolve();
        }
      }, 50);
    });
    recorder.stop();
    await stopped;
    stream.getTracks().forEach((track) => track.stop());
    const buffer = await new Blob(chunks, { type: recorder.mimeType || mime }).arrayBuffer();
    return { mime: recorder.mimeType || mime, bytes: Array.from(new Uint8Array(buffer)) };
  });
  if (!result) return null;
  return { mime: result.mime, buffer: Buffer.from(result.bytes) };
}
