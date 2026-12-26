import test, { expect } from '@playwright/test';
import { TOOLS, gotoHome, gotoView, watchPageErrors } from './helpers.js';

test.describe('application shell and routing', () => {
  test('home shell, navigation, history and deep links work without errors', async ({ page }) => {
    const errors = watchPageErrors(page);
    await gotoHome(page);

    await expect(page.getByRole('heading', { level: 1 })).toContainText('Make the internet');
    await expect(page.locator('#category-list a')).toHaveCount(7);
    for (const slot of ['#ad-slot-top', '#ad-slot-inline', '#ad-slot-footer']) {
      await expect(page.locator(slot)).toBeHidden();
    }
    await expect(page.locator('#install-button')).toBeHidden();
    await expect(page.locator('#main-content .tool-card')).toHaveCount(7);

    const nav = page.locator('#category-list');
    await nav.getByRole('link', { name: 'Font Lab' }).click();
    await expect(page).toHaveURL(/\/studio\/fontlab$/);
    await expect(page.locator('#tool-title-fontlab')).toBeVisible();
    await expect(page).toHaveTitle(/Font Lab · Vireo Studio/);
    await expect(nav.locator('a[aria-current="page"]')).toHaveAttribute('data-tool', 'fontlab');
    await expect(page.locator('#route-announcer')).toHaveText('Font Lab page loaded');

    await nav.getByRole('link', { name: 'Social Post Studio' }).click();
    await expect(page).toHaveURL(/\/studio\/post$/);
    await expect(page.locator('#tool-title-post')).toBeVisible();
    await expect(nav.locator('a[aria-current="page"]')).toHaveAttribute('data-tool', 'post');

    // Browser back/forward restores the previous tool and the home view.
    await page.goBack();
    await expect(page).toHaveURL(/\/studio\/fontlab$/);
    await expect(page.locator('#tool-title-fontlab')).toBeVisible();
    await expect(nav.locator('a[aria-current="page"]')).toHaveAttribute('data-tool', 'fontlab');

    await page.goForward();
    await expect(page).toHaveURL(/\/studio\/post$/);
    await expect(page.locator('#tool-title-post')).toBeVisible();

    await page.goBack();
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('#main-content .page[data-view="home"]')).toBeVisible();
    await expect(nav.locator('a[aria-current="page"]')).toHaveCount(0);

    // Deep link plus reload: the server fallback and the router resolve the route.
    await page.goto('/studio/aura');
    await expect(page.locator('#tool-title-aura')).toBeVisible();
    await page.reload();
    await expect(page.locator('#tool-title-aura')).toBeVisible();
    await expect(page).toHaveURL(/\/studio\/aura$/);

    // Unknown route renders the app's not-found view.
    await page.goto('/studio/not-a-real-tool');
    await expect(page.locator('#main-content .page[data-view="not-found"]')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('This page slipped off the board.');
    await expect(nav.locator('a[aria-current="page"]')).toHaveCount(0);
    await expect(page.locator('#main-content .error-panel')).toHaveCount(0);

    // Header settings link and privacy link route through the history API.
    await page.goto('/');
    await page.locator('#header-settings-link').click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
    await expect(page.locator('#header-settings-link')).toHaveAttribute('aria-current', 'page');

    await page.locator('.app-footer__links').getByRole('link', { name: 'Privacy & about' }).click();
    await expect(page).toHaveURL(/\/privacy$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Your work stays yours.' })).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('all seven tool modules load lazily and every view renders', async ({ page }) => {
    const errors = watchPageErrors(page);
    for (const tool of TOOLS) {
      await page.goto(`/studio/${tool.id}`);
      await expect(page.locator(`#main-content .page[data-tool="${tool.id}"]`)).toBeVisible();
      await expect(page.locator('h1')).toHaveText(tool.name);
      await expect(page.locator('#main-content .error-panel')).toHaveCount(0);
      await expect(page.locator('#main-content .boot-loading')).toHaveCount(0);
    }
    await gotoView(page, '/settings', 'settings');
    await gotoView(page, '/privacy', 'privacy');
    await gotoView(page, '/', 'home');
    await expect(page.locator('details.faq-item')).toHaveCount(0);
    await page.goto('/privacy');
    await expect(page.locator('details.faq-item')).toHaveCount(3);
    expect(errors).toEqual([]);
  });
});
