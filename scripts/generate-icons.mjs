import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const iconsDir = path.join(root, 'assets', 'icons');

async function renderSvg(browser, svg, size, { transparent = true } = {}) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(`<!doctype html><html><head><style>html,body{margin:0;padding:0;width:100%;height:100%;background:transparent}svg{display:block;width:100vw;height:100vh}</style></head><body>${svg}</body></html>`);
  const buffer = await page.screenshot({ type: 'png', omitBackground: transparent });
  await page.close();
  return buffer;
}

async function main() {
  const regular = await readFile(path.join(iconsDir, 'icon.svg'), 'utf8');
  const maskable = await readFile(path.join(iconsDir, 'icon-maskable.svg'), 'utf8');
  const browser = await chromium.launch();
  try {
    const jobs = [
      ['icon-512.png', regular, 512, true],
      ['icon-192.png', regular, 192, true],
      ['apple-touch-icon.png', regular, 180, true],
      ['favicon-32.png', regular, 32, true],
      ['icon-maskable-512.png', maskable, 512, false],
    ];
    for (const [name, svg, size, transparent] of jobs) {
      const png = await renderSvg(browser, svg, size, { transparent });
      await writeFile(path.join(iconsDir, name), png);
      console.log(`wrote assets/icons/${name} (${png.length} bytes)`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
