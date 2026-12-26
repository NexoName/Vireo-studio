import test, { expect } from '@playwright/test';
import { assertNoHorizontalOverflow, watchPageErrors } from './helpers.js';

const WIDTHS = [320, 390, 768, 1440];
const ROUTES = [
  { path: '/', ready: '#main-content .page[data-view="home"]' },
  { path: '/studio/fontlab', ready: '#main-content .page[data-tool="fontlab"]' },
  { path: '/studio/motion', ready: '#main-content .page[data-tool="motion"]' },
  { path: '/settings', ready: '#main-content .page[data-view="settings"]' },
];

test.describe('responsive layout and sticky controls', () => {
  test('no horizontal page overflow and no sticky header overlap across widths and routes', async ({ page }) => {
    const errors = watchPageErrors(page);
    for (const width of WIDTHS) {
      const height = width <= 390 ? 760 : 900;
      await page.setViewportSize({ width, height });
      for (const route of ROUTES) {
        await page.goto(route.path);
        await expect(page.locator(route.ready)).toBeVisible();
        await assertNoHorizontalOverflow(page);

        const layout = await page.evaluate(() => {
          const header = document.querySelector('.app-header').getBoundingClientRect();
          const pageEl = document.querySelector('#main-content .page').getBoundingClientRect();
          const nav = document.querySelector('#category-nav').getBoundingClientRect();
          return {
            headerTop: header.top,
            headerBottom: header.bottom,
            headerWidth: header.width,
            pageTop: pageEl.top,
            navWidth: nav.width,
            innerWidth: window.innerWidth,
          };
        });
        expect(layout.headerTop, `${route.path} @ ${width}: header top`).toBeGreaterThanOrEqual(-0.5);
        expect(layout.headerWidth, `${route.path} @ ${width}: header width`).toBeLessThanOrEqual(layout.innerWidth + 1);
        expect(layout.navWidth, `${route.path} @ ${width}: nav width`).toBeLessThanOrEqual(layout.innerWidth + 1);
        expect(layout.pageTop, `${route.path} @ ${width}: page starts below the header`).toBeGreaterThanOrEqual(layout.headerBottom - 1);
      }
    }
    expect(errors).toEqual([]);
  });

  test('preview actions and sticky header stay inside the viewport without overlapping', async ({ page }) => {
    const errors = watchPageErrors(page);
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/studio/fried');
      await expect(page.locator('#main-content .page[data-tool="fried"]')).toBeVisible();
      await assertNoHorizontalOverflow(page);

      const geometry = await page.evaluate(() => {
        const buttons = [...document.querySelectorAll('.preview-actions .btn')]
          .filter((el) => el.offsetParent !== null)
          .map((el) => {
            const rect = el.getBoundingClientRect();
            return { label: el.textContent.trim(), left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
          });
        const panel = document.querySelector('.preview-panel').getBoundingClientRect();
        const header = document.querySelector('.app-header');
        const stage = document.querySelector('.canvas-stage').getBoundingClientRect();
        const install = document.querySelector('#install-button');
        return {
          buttons,
          panel: { left: panel.left, right: panel.right },
          headerPosition: getComputedStyle(header).position,
          installHidden: install.hidden,
          innerWidth: window.innerWidth,
          stageBottom: stage.bottom,
          actionsTop: document.querySelector('.preview-actions').getBoundingClientRect().top,
        };
      });

      expect(geometry.buttons.length).toBeGreaterThanOrEqual(1);
      expect(geometry.actionsTop).toBeGreaterThanOrEqual(geometry.stageBottom - 1);
      for (const button of geometry.buttons) {
        expect(button.left, `${button.label} left @ ${width}`).toBeGreaterThanOrEqual(geometry.panel.left - 1);
        expect(button.right, `${button.label} right @ ${width}`).toBeLessThanOrEqual(Math.min(geometry.panel.right, geometry.innerWidth) + 1);
        expect(button.left, `${button.label} within viewport @ ${width}`).toBeGreaterThanOrEqual(-1);
        expect(button.right, `${button.label} within viewport @ ${width}`).toBeLessThanOrEqual(geometry.innerWidth + 1);
      }
      for (let i = 0; i < geometry.buttons.length; i += 1) {
        for (let j = i + 1; j < geometry.buttons.length; j += 1) {
          const a = geometry.buttons[i];
          const b = geometry.buttons[j];
          const overlap = !(a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5);
          expect(overlap, `${a.label} overlaps ${b.label} @ ${width}`).toBe(false);
        }
      }

      // Sticky header stays pinned after scrolling and keeps its full hit area on screen.
      await page.evaluate(() => window.scrollTo(0, 320));
      const sticky = await page.evaluate(() => {
        const header = document.querySelector('.app-header').getBoundingClientRect();
        return { top: header.top, bottom: header.bottom, scrollY: window.scrollY, innerWidth: window.innerWidth, width: header.width };
      });
      if (sticky.scrollY > 0) {
        expect(sticky.top).toBeGreaterThanOrEqual(-0.5);
        expect(sticky.top).toBeLessThanOrEqual(1);
      }
      expect(sticky.bottom).toBeGreaterThan(0);
      expect(sticky.width).toBeLessThanOrEqual(sticky.innerWidth + 1);
    }
    expect(errors).toEqual([]);
  });
});
