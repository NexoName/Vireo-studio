import test, { expect } from '@playwright/test';
import { gotoHome, gotoView, watchPageErrors } from './helpers.js';

test.describe('SEO metadata and discoverability files', () => {
  test('route metadata updates per tool, keeps private pages out of search, and serves robots and sitemap', async ({ page, request }) => {
    const errors = watchPageErrors(page);
    await gotoHome(page);

    const readMeta = () => page.evaluate(() => ({
      title: document.title,
      description: document.querySelector('meta[name="description"]')?.getAttribute('content') ?? '',
      robots: document.querySelector('meta[name="robots"]')?.getAttribute('content') ?? '',
      canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? '',
      ogTitle: document.querySelector('meta[property="og:title"]')?.getAttribute('content') ?? '',
      ogUrl: document.querySelector('meta[property="og:url"]')?.getAttribute('content') ?? '',
      ogImage: document.querySelector('meta[property="og:image"]')?.getAttribute('content') ?? '',
      twitterCard: document.querySelector('meta[name="twitter:card"]')?.getAttribute('content') ?? '',
      twitterTitle: document.querySelector('meta[name="twitter:title"]')?.getAttribute('content') ?? '',
      headings: [...document.querySelectorAll('h1')].length,
    }));

    const origin = new URL(page.url()).origin;
    const home = await readMeta();
    expect(home.title).toBe('Vireo Studio · Local-first social media and meme studio');
    expect(home.description.length).toBeGreaterThan(60);
    expect(home.robots).toBe('index,follow');
    expect(home.canonical).toBe(`${origin}/`);
    expect(home.ogTitle).toBe(home.title);
    expect(home.ogUrl).toBe(`${origin}/`);
    expect(home.ogImage).toBe(`${origin}/assets/icons/icon-512.png`);
    expect(home.twitterCard).toBe('summary');
    expect(home.twitterTitle).toBe(home.title);
    expect(home.headings).toBe(1);

    // Client-side navigation updates every tag without a reload.
    await page.locator('#category-list').getByRole('link', { name: 'Deep-Fried Meme Editor' }).click();
    await expect(page).toHaveURL(/\/studio\/fried$/);
    await expect(page.locator('#tool-title-fried')).toBeVisible();
    await expect(page).toHaveTitle('Deep-Fried Meme Editor · Vireo Studio');
    const fried = await readMeta();
    expect(fried.title).toBe('Deep-Fried Meme Editor · Vireo Studio');
    expect(fried.description).toMatch(/Deep-fry a photo/);
    expect(fried.canonical).toBe(`${origin}/studio/fried`);
    expect(fried.ogUrl).toBe(`${origin}/studio/fried`);
    expect(fried.ogTitle).toBe(fried.title);
    expect(fried.robots).toBe('index,follow');

    // Settings is a private workspace page and must not be indexed.
    await gotoView(page, '/settings', 'settings');
    const settings = await readMeta();
    expect(settings.robots).toBe('noindex,nofollow');
    expect(settings.title).toBe('Settings · Vireo Studio');

    // The not-found view is also noindex, including unknown tool routes.
    await page.goto('/studio/does-not-exist');
    await expect(page.locator('#main-content .page[data-view="not-found"]')).toBeVisible();
    const missing = await readMeta();
    expect(missing.robots).toBe('noindex,nofollow');
    expect(missing.title).toBe('Page not found · Vireo Studio');

    // Direct deep-link load starts with the tool metadata already applied.
    await page.goto('/studio/chat');
    await expect(page.locator('#tool-title-chat')).toBeVisible();
    const chat = await readMeta();
    expect(chat.title).toBe('Chat Meme · Vireo Studio');
    expect(chat.canonical).toBe(`${origin}/studio/chat`);

    // Discoverability files are served as static assets with their own content types.
    const robots = await request.get('/robots.txt');
    expect(robots.status()).toBe(200);
    expect(robots.headers()['content-type']).toContain('text/plain');
    const robotsText = await robots.text();
    expect(robotsText).toMatch(/^User-agent: \*$/m);
    expect(robotsText).toContain('Disallow: /settings');
    expect(robotsText).toContain('Sitemap: ');

    const sitemap = await request.get('/sitemap.xml');
    expect(sitemap.status()).toBe(200);
    expect(sitemap.headers()['content-type']).toContain('xml');
    const sitemapText = await sitemap.text();
    expect(sitemapText).toContain('<urlset');
    for (const id of ['fontlab', 'symbols', 'aura', 'post', 'chat', 'fried', 'motion']) {
      expect(sitemapText).toContain(`/studio/${id}</loc>`);
    }
    expect(sitemapText).not.toContain('/settings</loc>');

    expect(errors).toEqual([]);
  });
});
