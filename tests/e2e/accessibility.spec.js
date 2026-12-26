import test, { expect } from '@playwright/test';
import { gotoHome, gotoTool, watchPageErrors } from './helpers.js';

test.describe('accessibility, motion and blocked clipboard', () => {
  test('skip link, keyboard navigation and focus management work', async ({ page }) => {
    const errors = watchPageErrors(page);
    await gotoHome(page);

    await page.keyboard.press('Tab');
    const skipState = await page.evaluate(() => {
      const el = document.activeElement;
      const rect = el.getBoundingClientRect();
      return { className: el.className, top: rect.top, left: rect.left, width: rect.width, height: rect.height };
    });
    expect(skipState.className).toContain('skip-link');
    expect(skipState.top).toBeGreaterThanOrEqual(0);
    expect(skipState.left).toBeGreaterThanOrEqual(0);
    expect(skipState.width).toBeGreaterThan(20);

    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#main-content$/);
    const afterSkip = await page.evaluate(() => ({ id: document.activeElement?.id, inMain: Boolean(document.activeElement?.closest?.('#main-content')) }));
    expect(afterSkip.inMain || afterSkip.id === 'main-content').toBe(true);

    // Reset focus and navigate with the keyboard through the category nav.
    await page.evaluate(() => { document.activeElement?.blur?.(); window.scrollTo(0, 0); });
    const fontLink = page.locator('#category-list a[data-tool="fontlab"]');
    await fontLink.focus();
    await expect(fontLink).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/studio\/fontlab$/);
    await expect(page.locator('#tool-title-fontlab')).toBeVisible();
    const toolFocus = await page.evaluate(() => {
      const el = document.activeElement;
      return { tag: el?.tagName, id: el?.id, text: el?.textContent };
    });
    expect(toolFocus.id).toBe('tool-title-fontlab');
    expect(toolFocus.tag).toBe('H1');

    await page.keyboard.press('Tab');
    const nextFocus = await page.evaluate(() => ({
      tag: document.activeElement?.tagName,
      inMain: Boolean(document.activeElement?.closest?.('#main-content')),
      visible: document.activeElement ? document.activeElement.getBoundingClientRect().height > 0 : false,
    }));
    expect(nextFocus.visible).toBe(true);
    expect(nextFocus.inMain).toBe(true);

    // Chip groups expose pressed state to assistive tech.
    await gotoTool(page, 'aura');
    const receipt = page.locator('#aura-formats .chip[data-value="receipt"]');
    const card = page.locator('#aura-formats .chip[data-value="card"]');
    await expect(receipt).toHaveAttribute('aria-pressed', 'true');
    await card.focus();
    await page.keyboard.press('Enter');
    await expect(card).toHaveAttribute('aria-pressed', 'true');
    await expect(receipt).toHaveAttribute('aria-pressed', 'false');
    expect(errors).toEqual([]);
  });

  test('reduced-motion preference removes animations and smooth scrolling', async ({ page }) => {
    await gotoHome(page);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const normal = await page.evaluate(() => ({
      scroll: getComputedStyle(document.documentElement).scrollBehavior,
      transition: getComputedStyle(document.querySelector('.tool-card')).transitionDuration,
    }));
    expect(normal.scroll).toBe('smooth');

    await page.emulateMedia({ reducedMotion: 'reduce' });
    const reduced = await page.evaluate(() => {
      const card = document.querySelector('.tool-card');
      const header = document.querySelector('.app-header');
      return {
        scroll: getComputedStyle(document.documentElement).scrollBehavior,
        transition: getComputedStyle(card).transitionDuration,
        animation: getComputedStyle(header).animationDuration,
        matches: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      };
    });
    expect(reduced.matches).toBe(true);
    expect(reduced.scroll).toBe('auto');
    expect(['0.001ms', '1e-06s', '0s']).toContain(reduced.transition);
    expect(['0.001ms', '1e-06s', '0s']).toContain(reduced.animation);
  });

  test('blocked clipboard opens a selected manual-copy dialog and Escape restores focus', async ({ page }) => {
    const errors = watchPageErrors(page);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: () => Promise.reject(new DOMException('Clipboard is blocked', 'NotAllowedError')) },
      });
      Document.prototype.execCommand = () => false;
    });
    await gotoTool(page, 'symbols');
    await page.locator('#symbols-modes .chip[data-value="bio"]').click();
    await page.locator('#symbols-bio-input').fill('designer, maker & friend!\nbased online');
    const copyButton = page.locator('#symbols-bio-copy');
    await copyButton.click();
    const dialog = page.locator('dialog.app-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Copy your formatted bio' })).toBeVisible();
    await expect(dialog).toContainText('Clipboard access is blocked');

    const fallback = page.locator('.copy-fallback');
    await expect(fallback).toBeVisible();
    await expect(fallback).toHaveAttribute('readonly', '');
    const value = await fallback.inputValue();
    expect(value).toContain('designer, maker & friend!');
    expect(value).toContain('based online');

    const selection = await page.evaluate(() => {
      const field = document.querySelector('.copy-fallback');
      return {
        focused: document.activeElement === field,
        start: field.selectionStart,
        end: field.selectionEnd,
        length: field.value.length,
      };
    });
    expect(selection.focused).toBe(true);
    expect(selection.start).toBe(0);
    expect(selection.end).toBe(selection.length);
    expect(selection.length).toBeGreaterThan(20);

    await page.keyboard.press('Escape');
    await expect(page.locator('dialog.app-dialog')).toHaveCount(0);
    await expect(copyButton).toBeFocused();
    await expect(copyButton).toBeEnabled();

    // Font Lab uses the same fallback.
    await gotoTool(page, 'fontlab');
    await page.locator('#fontlab-copy').click();
    await expect(page.locator('dialog.app-dialog')).toBeVisible();
    await expect(page.locator('.copy-fallback')).toHaveValue(/\S{6,}/);
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page.locator('dialog.app-dialog')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});
