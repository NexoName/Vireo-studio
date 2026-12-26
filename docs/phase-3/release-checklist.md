# Phase 3 Release Checklist

Date: 2026-12-26
Status: **Ready with limitations** (see verdict at the end).

## 1. Automated gates

- [x] `npm run check` passed: 108 JS files, 360 local references, 74 runtime modules.
- [x] `npm run test:unit` passed: 99 tests.
- [x] `npm run test:integration` passed: 19 tests.
- [x] `npm run test:e2e` passed: 46 tests (23 scenarios × desktop-chromium and mobile-chromium).
- [x] New SEO unit and E2E tests passed.
- [x] No skipped or todo tests.
- [x] No console or page errors during tested flows.

## 2. Build and static deployment

- [x] No build step, no bundler, no backend, no Node.js runtime in production.
- [x] Static entry points exist: `index.html`, `offline.html`, `manifest.webmanifest`, `sw.js`, `_headers`, `robots.txt`, `sitemap.xml`, `css/`, `js/`, `assets/`.
- [x] No catch-all `_redirects` file and no top-level `404.html`; Cloudflare Pages provides the automatic SPA fallback.
- [x] All local imports and HTML asset references resolve (`npm run check`).
- [x] Deep links such as `/studio/fried`, `/studio/post`, `/privacy` and `/settings` work on refresh or direct load through the SPA fallback (E2E).
- [x] Unknown routes render the in-app not-found view without a server error and with `noindex,nofollow`.
- [ ] **Confirm on the live Cloudflare Pages URL** (not performed from this workspace; no remote or account access was used).

### Cloudflare Pages settings to keep

| Setting | Value |
| --- | --- |
| Framework preset | None |
| Build command | Empty |
| Build output directory | `/` (repository root) |
| Environment variables | None required |

Do not change Cloudflare account settings, DNS or project configuration without authorization. No account-level change was made in this phase.

## 3. SEO release steps (required before public launch)

- [x] Page title, meta description, robots meta, canonical link, Open Graph and Twitter/X card tags exist in `index.html`.
- [x] Per-route metadata updates for home, all seven tools, privacy, settings and not-found.
- [x] Settings and not-found pages are `noindex,nofollow`; `robots.txt` disallows `/settings`.
- [x] `robots.txt` and `sitemap.xml` exist and list only public routes.
- [ ] **Set the production origin.** Choose one of these before deploying:
  1. Set `SITE_URL` in `js/config/site.js` to the production origin (for example the Cloudflare Pages project URL), or
  2. Run `SITE_URL=<production-origin> npm run seo` before deploy.
- [ ] Run `npm run seo` after setting the origin, and confirm `robots.txt` and `sitemap.xml` contain the production origin, not `http://localhost:3000`.
- [ ] After deploy, fetch `/robots.txt`, `/sitemap.xml` and a tool page from the live origin and confirm the canonical and `og:url` values use the production origin. If `SITE_URL` in `js/config/site.js` is empty, the app uses the current page origin at runtime, so canonical and social tags are still correct; only the static sitemap/robots need the build step.

## 4. Service worker and cache release steps

- [x] `CACHE_VERSION` was bumped to `v1.2.0` for the Phase 3 shell changes.
- [x] New modules (`/js/core/meta.js`, `/js/config/site.js`) are in `PRECACHE`.
- [x] Every runtime JS/CSS file is precached (unit test).
- [x] Update flow waits for user action and flushes autosave before activation.
- [x] Old `vireo-shell-*` caches are deleted on activate.
- [x] Offline reload, client navigation, deep-link navigation and PNG export pass.
- [x] `_headers` marks `/sw.js` as no-cache/no-store, so Cloudflare deploys are not masked by the browser HTTP cache.
- [ ] On every future deploy that changes shell files, bump `CACHE_VERSION` in `sw.js` (for example `v1.2.0` → `v1.2.1`). Forgetting this leaves returning users on the old shell.
- [ ] On the live deploy, verify a version bump shows "A new version is ready" and does not force a reload.

## 5. Security and privacy

- [x] No backend, no analytics, no third-party fonts or scripts, no runtime external URLs.
- [x] No unsafe HTML sinks in runtime code (static unit test).
- [x] Strict CSP in `_headers`; the app has no inline scripts or styles.
- [x] Ads are disabled by default; no ad network is integrated. Keep Adsterra and other ad networks disabled in this phase.
- [x] No paid APIs or credentials in the repository.
- [x] Media validation, local-only processing, mock-post labels and honest export labels are in place.
- [ ] Review the privacy page text on the live site and confirm it matches any future ad or deployment change.

## 6. Accessibility and UI

- [x] Keyboard navigation, skip link, focus after routing, focus-visible styles, dialog Escape and focus return tested.
- [x] Reduced-motion preference tested.
- [x] Live regions announce route changes, save status, export status and toasts.
- [x] No horizontal overflow at 320, 390, 768 and 1440 px (E2E).
- [x] Touch targets and layout at mobile sizes verified in emulation.
- [ ] Real screen reader pass (TalkBack, VoiceOver, NVDA) on a physical device.
- [ ] Portrait/landscape rotation and safe-area insets on a real phone.

## 7. Manual verification still required

See `MANUAL_DEVICE_CHECKLIST.md` for full steps. Minimum before a public beta:

1. Load the live Cloudflare HTTPS URL on a real low-end Android phone in Chrome. Run the checklist sections 1, 5, 7, 9, 11 and 12.
2. Load the live URL on desktop Firefox and confirm each tool opens, worker/main-thread fallback is labelled, exports work and share falls back to download.
3. Load on iOS Safari (current iPhone), test uploads, clipboard fallback, share sheet cancel, recording support or honest disabled state, and standalone home-screen mode.
4. Verify the install prompt and installed app launch on Android Chrome and iOS Safari.
5. Verify production headers and cache behaviour with browser DevTools on the live URL: CSP present, `/sw.js` no-store, manifest served as `application/manifest+json`, sitemap and robots use the production origin.
6. Run a real share sheet with a PNG and cancel once.
7. Run a real 30 MB-class video and a large photo to confirm rejection/acceptance limits on the device.

## 8. Known issues and limitations

- Firefox, Safari/WebKit and Samsung Internet were not run in this environment.
- No physical-device, real low-memory, frame-rate or battery measurements exist.
- The production Cloudflare origin is not recorded in this workspace; static sitemap/robots use the documented local default until `SITE_URL` is set and `npm run seo` is run.
- Video clips are silent, use negotiated containers (WebM or MP4) and are recorded from the preview canvas only.
- Animated GIFs are still first frames only.
- Deep-fried exports cap the long edge at 1600 px.
- `npm run icons` needs optional `sharp` and `png-to-ico` packages that are not in `package.json`.
- Autosave failure (for example a full IndexedDB) pauses a service-worker update by design until storage is freed and the user retries.
- Ads remain placeholders only; connecting an ad provider would need CSP and privacy text changes.

## 9. Verdict

**READY WITH LIMITATIONS**

The static PWA is feature-complete for the seven tools, passes 164 automated tests (99 unit, 19 integration, 46 desktop/mobile Chromium E2E), has no known blocking defects in tested flows, and is structurally ready for Cloudflare Pages static hosting. It is not marked READY FOR BETA because Firefox, Safari/iOS, Samsung Internet, physical low-end Android hardware, the live Cloudflare deployment and real share/clipboard/permission flows were not verified in this environment. Complete the manual checklist items above, set the production `SITE_URL` and run `npm run seo` before a broad public launch.
