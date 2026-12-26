# Phase 3 Test Record

Date: 2026-12-26
Environment: Node.js v24.22.1, `@playwright/test` 1.66.1, `fake-indexeddb` 6.2.9, Chromium headless (Playwright build 1260) on the build VM. On this VM Chromium needed extracted system libraries and a font config through `LD_LIBRARY_PATH` and `FONTCONFIG_FILE`; that is a VM workaround, not a repository requirement.

Site under test: static files served by `scripts/serve.mjs` over `http://127.0.0.1` with the production CSP and headers.

## Commands executed

```bash
npm run seo
npm run check
npm run test:unit
npm run test:integration
npx playwright test --reporter=line --workers=2
npx playwright test tests/e2e/seo.spec.js --reporter=line --workers=2
```

## Results

| Check | Result | Evidence |
| --- | --- | --- |
| SEO generator | Passed | `npm run seo` wrote `robots.txt` and `sitemap.xml` for the local default origin with a warning that `SITE_URL` is not configured; 9 routes. |
| Syntax/import check | Passed | `npm run check`: 108 JavaScript files syntax-checked, 360 local imports and HTML references verified, 74 runtime modules. |
| Unit tests | **99 passed, 0 failed** | `npm run test:unit` (`node --test "tests/unit/*.test.js"`). |
| Integration tests | **19 passed, 0 failed** | `npm run test:integration`. |
| E2E desktop Chromium | **23 passed, 0 failed** | Full suite, 1280×900 profile. |
| E2E mobile Chromium | **23 passed, 0 failed** | Full suite, Pixel 5 emulation (393×851, touch, DPR 2.75). |
| **Total automated tests** | **164 passed, 0 failed** | 99 unit + 19 integration + 46 E2E (23 scenarios × 2 projects). |

The first full E2E run had 44 passed and 2 failed (`seo.spec.js` on desktop and mobile). Cause: the test read the document title immediately after the URL changed, before the lazy tool module finished mounting and the route metadata was applied. Test fix: wait for the tool heading and expected title before reading metadata. The focused re-run of `seo.spec.js` passed on both projects (2 passed). No runtime code changed after the full run.

## Coverage by area

### Unit (99)

- Existing Phase 1/2 suites: routes, settings, autosave, ads, capabilities/export, share/clipboard, media, text, unicode, layers/history/pixels, tool pure logic, tool contracts, update coordinator, static assets.
- New `tests/unit/seo.test.js` (6 tests):
  - site URL normalization rejects non-http(s) values and strips paths; origin resolution prefers config, then page origin.
  - route metadata for home, tool, privacy, settings and not-found/missing tool; settings and missing pages are `noindex,nofollow`; tool title/description come from the registry.
  - `applyDocumentMeta` creates or updates description, robots, Open Graph, Twitter card, canonical and title without HTML injection.
  - `index.html` contains description, robots, canonical, Open Graph and Twitter tags, each key once.
  - `robots.txt` and `sitemap.xml` exist, disallow `/settings`, include home, `/privacy` and all seven tool routes, and use absolute sitemap URLs.
  - SEO origin precedence: environment, then config, then documented local default.

### Integration (19)

- Router lazy loading, cleanup order, history, autosave flush, error panel and retry.
- Tool lifecycle contract and mount/cleanup normalisation.
- IndexedDB drafts and media, legacy migration, future-version protection, quota failure simulation with retry.
- Service-worker update coordinator, including flush-before-activate and pause when a save fails.

### E2E (23 scenarios × 2 projects)

- Shell routing, navigation, history, deep links, unknown route, lazy loading of all seven tools.
- Settings: themes, low-performance mode, credit default, ad switches, delete all local data.
- Responsive widths 320–1440, sticky header, preview action layout.
- Accessibility: skip link, keyboard focus after routing, reduced motion, blocked clipboard manual-copy dialog and Escape focus return.
- Share/export fallbacks: unsupported sharing, blocked share sheet.
- Offline: cache contents (`vireo-shell-v1.2.0`), offline home, client navigation, hard navigation to `/studio/post`, offline PNG export; waiting update, update announcement without reload, flush, activation and old-cache cleanup (`v1.2.1` only).
- Font Lab, Symbol Vault, Aura Receipt, Social Post Studio, Chat Meme, Deep-Fried Meme Editor, Video Caption Maker end-to-end flows (inputs, live preview actions, uploads, rejection paths, copy/share/export, reload restore, reset confirmation, reset).
- New `tests/e2e/seo.spec.js` (1 scenario × 2 projects):
  - Home metadata values and absolute canonical/OG URLs from the current origin.
  - Client-side navigation to Deep-Fried updates title, description, canonical, `og:url`, `og:title` without reload.
  - Settings and unknown tool routes return `noindex,nofollow`.
  - Direct deep link to Chat has tool title and canonical.
  - `/robots.txt` and `/sitemap.xml` return 200 with the right content types, disallow `/settings`, include all seven tool routes and exclude `/settings` from the sitemap.
  - No console or page errors.

## Tool-by-tool functional verification (automated)

| Tool | Inputs and preview | Upload | Export | Copy / share | Reset / reload | Errors / limits |
| --- | --- | --- | --- | --- | --- | --- |
| Font Lab | Styles, presets, Zalgo intensity; preserving punctuation, digits and emoji | n/a | PNG card download, signature checked | Copy text | Reload restores; reset asks and restores defaults | Bounded Zalgo; empty text safe |
| Symbol Vault | Invisible characters, count, bio formatting | n/a | n/a | Copy, share bio falls back to clipboard with explanation | Reload restores bio/style | Unsupported share path tested |
| Aura Receipt | Subject, vibe, intention, seed; deterministic summary; re-roll changes seed | n/a | PNG card; card format hides theme | Share fallback path tested via shared helper | Reload restores state and reading | Empty inputs safe |
| Social Post Studio | Platform switch, long emoji caption wrapping, timestamp, stats, verified | Photo add/remove | PNG download | Share fallback via shared path | Reload restores text and photo | Corrupt image rejected; oversized rejected before storage; existing photo kept |
| Chat Meme | Edit, add, delete, reorder with stable IDs, typing state | Wallpaper path in shared media code | PNG download | Share fallback via shared path | Reload restores IDs and messages; reset restores defaults | Bad input sanitized |
| Deep-Fried | Nudge buttons, keyboard, mouse drag, pointer cancel restores, undo/redo, intensity | Photo upload, corrupt replacement rejected | PNG up to 1600 px | Share fallback via shared path | Reload restores photo, position, text, intensity | Worker and main-thread fallback labelled |
| Video Caption Maker | Caption, position, chroma switch, key/background, tolerance, playback | Real WebM clip, corrupt video, oversized/unsupported, GIF as still | PNG still, negotiated silent clip download | Share fallback via shared path | Reload restores caption source | Empty export blocked; GIF recording disabled; format shown honestly |

## Not tested automatically

- Real Firefox, Safari/WebKit and Samsung Internet engines.
- Physical Android/iOS devices, real touch dragging, real camera/gallery pickers, real screen readers.
- Native share sheets and OS clipboard permission prompts (replaced by init scripts).
- PWA install prompt (`beforeinstallprompt` does not fire in headless Chromium); default hidden state is tested.
- Live Cloudflare Pages deployment and CDN headers.
- Physical low-memory pressure and frame-rate measurements.
- Browser-native disk quota exhaustion (quota is simulated at the IndexedDB transaction boundary in Node).

Exact manual steps for these items are in `MANUAL_DEVICE_CHECKLIST.md` and `docs/phase-3/release-checklist.md`.
