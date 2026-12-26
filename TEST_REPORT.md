# Vireo Studio — Test Report

> Phase 3 update: this file records the Phase 2 run. The Phase 3 audit, final test record with the SEO tests and worker cache `v1.2.0`, performance measurements, compatibility notes and release checklist are in `docs/phase-3/`. Phase 3 totals: 99 unit, 19 integration and 46 E2E tests passed.

Date: 2026-12-26. Phase 1 shell plus seven production creative tools.
Runtime: Node.js v24.22.1, `@playwright/test` 1.66.1, `fake-indexeddb` 6.2.9, Chromium headless.
Site under test: static files served by `scripts/serve.mjs` over `http://127.0.0.1:<port>` (never `file://`).

## Commands

```bash
npm run check                 # syntax + local import/asset check
npm run test:unit             # Node test runner
npm run test:integration      # Node test runner + fake-indexeddb
npx playwright install --with-deps chromium
npm run test:e2e              # Playwright, desktop-chromium + mobile-chromium projects
npm test                      # check + unit + integration + E2E
```

In this build VM, Chromium needed `LD_LIBRARY_PATH=/tmp/vireo-libs/...` and `FONTCONFIG_FILE=/tmp/vireo-fonts.conf` because system libraries could not be installed. That is a VM workaround, not a repository requirement. The normal command is `npx playwright install --with-deps chromium && npm test`.

## Final results

Final runs completed after the last code change. Documentation edits followed and do not change runtime behavior.

| Check | Result | Details |
| --- | --- | --- |
| Syntax and imports (`npm run check`) | **Passed** | 103 JavaScript files syntax-checked; 340 local import and HTML asset references verified; 72 runtime modules. |
| Unit (`npm run test:unit`) | **Passed** | 93 passed, 0 failed. |
| Integration (`npm run test:integration`) | **Passed** | 19 passed, 0 failed. |
| E2E desktop Chromium (`--project=desktop-chromium`) | **Passed** | 22 passed, 0 failed. 1280×900 desktop profile. |
| E2E mobile Chromium (`--project=mobile-chromium`) | **Passed** | 22 passed, 0 failed. Pixel 5 emulation: 393×851, touch, mobile viewport, DPR 2.75. |
| **Total automated tests** | **156 passed, 0 failed** | 93 unit + 19 integration + 44 E2E (22 scenarios × 2 projects). |

No test is skipped or marked todo when the recording capability probe succeeds. The Video Caption Maker test uses `test.skip(!clip, ...)` only if the headless browser cannot negotiate a clip; in the final run it negotiated and executed on both projects.

## Unit tests — 93 passed

Files in `tests/unit`:

- `routes.test.js` — path normalization, static routes, every tool route, malformed and unsupported routes.
- `settings.test.js` — default settings (including `creditTag: false`), validation and unknown keys, legacy v0 migration, future-version protection, localStorage envelopes, corrupt JSON and blocked/full storage, settings store events and in-memory fallback.
- `autosave.test.js` — debounce and latest-snapshot saves, payload snapshots, queued saves during in-flight writes, quota failure keeps draft dirty and succeeds on retry, newer edits during failed save, `flushAll` failure reporting, dispose cancels timers, throwing status listeners.
- `ads.test.js` — fixed slot IDs `ad-slot-top`, `ad-slot-inline`, `ad-slot-footer`; hidden by default; master switch plus per-slot visibility; DOM state changes; settings listener cleanup.
- `capabilities-export.test.js` — capability detection with missing/throwing APIs; file-share detection; clipboard detection; export filename safety; canvas-to-blob; download object URL revocation; export method selection; video MIME negotiation.
- `share-clipboard.test.js` — missing `share`/`canShare`/`File`; `canShare` rejects files; real `File` share success; cancelled and blocked share sheets; clipboard success; textarea fallback and focus restoration; blocked clipboard; unavailable APIs.
- `media.test.js` — type, size and empty-file validation; dimension and megapixel limits; media IDs; decode via `createImageBitmap`, invalid bitmaps, unavailable decoder, HTMLImageElement fallback with object URL revoked on success and failure.
- `text.test.js` — font strings, copy normalization, word wrapping and long-word breaking, fit-to-box sizing, truncation with ellipsis, empty text.
- `unicode.test.js` — font styles map letters and digits, keep punctuation and newlines, and leave emoji intact; upside down, reversed, spaced and combining styles preserve all characters; Zalgo intensity is clamped and each glyph gets a bounded number of marks; Zalgo is deterministic with a seed and leaves whitespace clean; invisible characters are real blank code points and the builder is bounded; grapheme-aware wrapping keeps emoji sequences and accents whole.
- `layers-history-pixels.test.js` — layer coordinates convert between pixels and normalized units and clamp cleanly; moving and nudging layers stays inside the safe canvas margin; undo/redo stack commits changes, clears redo on a new edit, and keeps a bounded history; `createHistory` ignores identical snapshots and returns copies; deep fry is deterministic for a seed, bounded, and leaves alpha alone; chroma composite replaces key green with the background and keeps foreground colors.
- `tools.test.js` — bio formatter keeps words and punctuation, limits rows and applies styles; seeded aura generation is deterministic, bounded and changes with inputs; social post caption wrapping truncates with an ellipsis and never splits surrogate pairs; chat message IDs stay stable through edits and reordering, and new IDs are unique; deep-fried layers keep stable IDs, clamp positions, and undo restores moves; motion file validation rejects bad types, oversized and mismatched files; `drawMotionCaption` fits text and respects an empty caption; video MIME negotiation never claims an unsupported container; `shareText` reports unsupported, cancelled, blocked and shared outcomes.
- `tool-contracts.test.js` — every tool module default-exports the full lifecycle contract and uses its registry id; `serialize()`, `restore()` and `destroy()` are safe before mount.
- `update-coordinator.test.js` — no early announcement; first-install activation does not reload; update announced once; **flush before activation**; blocked autosave pauses the update and allows retry; flush exception becomes a paused update; fallback reload timer; synchronous `controllerchange`; destroy cleanup.
- `static-assets.test.js` — every runtime JS/CSS file is in `sw.js` precache and exists; no self-caching of `sw.js`; no external precache URLs; `skipWaiting` only in the message handler; offline fallback chain; manifest fields, icons and shortcuts; single semantic landmarks and ad containers hidden by default; no inline script/style in `index.html`; icon sprite completeness; no unsafe HTML sinks or external URLs in runtime; CSP/security headers and SPA redirect; offline page.

## Integration tests — 19 passed

Files in `tests/integration`:

- `router.test.js` — lazy tool loading, cleanup order (flush → destroy → load → mount), history push on navigation, back/forward remount, same-path navigation no-op, unknown tool routes, autosave flush failure reporting, load failure error panel and retry, view failure, throwing destroy containment.
- `tool-lifecycle.test.js` — contract validation, registry metadata and `context.tool`, cleanup normalization, preserving object handles, load and return-shape failures.
- `drafts-idb.test.js` — IndexedDB upgrade creates `drafts` and `media`; draft CRUD and ordering; media blob storage; legacy `{ values, previewUrl }` migration to `{ state }` with transient fields dropped; future-version records ignored; unavailable IndexedDB produces typed errors and no unhandled rejection; **quota failure simulation** by making the next read/write transaction throw `QuotaExceededError`, proving autosave reports `code: 'quota'`, keeps the draft dirty, then persists on retry.

## E2E tests — 44 passed (22 scenarios × 2 projects)

Files in `tests/e2e` (every scenario runs on desktop and mobile profiles):

| Spec | Scenarios | Coverage |
| --- | --- | --- |
| `shell.spec.js` | 2 | Home shell, 7 nav links, lazy tools, history back/forward, deep links and reload, unknown route, Settings/Privacy routes, ad slots hidden by default; all seven tools and views render with no error panel, no boot loader left and no console/page errors. |
| `settings.spec.js` | 4 | Theme system/dark/light, live system preference change, persistence, theme-color meta; low-performance mode persistence and effect; credit default off affects fresh drafts while an existing draft keeps its saved choice; ad master/slot switches, hidden/visible/aria/data state, persistence across reload; delete-all flow with cancel and confirm, IndexedDB drafts and media both reach 0, defaults restored. |
| `responsive.spec.js` | 2 | Widths 320, 390, 768 and 1440 on main routes: no horizontal document overflow, header and nav fit, page starts below sticky header. Preview actions fit within panel/viewport at 320/390/1280 without overlapping; canvas stage ends above actions; sticky header stays pinned at top after scroll. |
| `accessibility.spec.js` | 3 | Skip link by Tab and Enter; keyboard activation of nav link moves focus to tool `h1`; next Tab is inside main content; chip group keyboard toggle and `aria-pressed`. Reduced-motion media emulation sets scroll behavior to `auto` and animation/transition durations to ≈0. Blocked clipboard (init script rejects `writeText`, disables `execCommand`): manual-copy dialog opens, text is selected and focused, Escape closes and returns focus to the copy button. |
| `share-export.spec.js` | 2 | Unsupported file sharing: Share falls back to valid PNG download and an informational toast. Blocked share sheet (`NotAllowedError`): reports "Sharing was blocked" and downloads the PNG instead. |
| `offline-update.spec.js` | 2 | After first controlled load, cache holds `vireo-shell-v1.1.0`; with the browser offline, Home reloads, client navigation opens Font Lab, hard navigation to `/studio/post` works and PNG export still runs. Update: temp copy of the site served on another port, `CACHE_VERSION` changed `v1.1.0` → `v1.1.1`, `registration.update()` produces a waiting worker and "A new version is ready" toast **without reloading the page**; clicking "Update now" flushes autosave, activates the new worker, reloads, and caches only the new version. |
| `tools-text.spec.js` | 4 | Font Lab: default credit off, styled text preserves punctuation, presets, Zalgo intensity changes output length and adds combining marks, copy works, PNG card download, reload restores text/intensity, reset cancel keeps work and confirm restores defaults. Symbol Vault: invisible character selection/count/output/copy, bio small-caps formatting keeps line breaks, copy excludes the credit until it is enabled, share bio falls back to clipboard with explanatory toast, reload restores bio and style, vault has over 30 copyable symbols. Aura Receipt: deterministic summary, seed advance on re-roll changes reading, card format hides theme control, PNG download, reload restores subject/intention/format and the same reading. Social Post Studio: long emoji caption, platform switch to X, PNG download, reload restores text and photo, corrupt image rejected with stored photo kept, oversized image rejected before storage, photo removal. |
| `tools-media.spec.js` | 3 | Chat Meme: edit message, reorder with stable IDs, add/delete, save and PNG download with expected filename and signature, reload restores contact/status/typing/messages and IDs, reset confirm restores default contact, typing and default message IDs. Deep-Fried: default credit off, button nudges, undo/redo, keyboard nudge, synthetic pointer cancellation restores position, real mouse drag, text edit undo/redo, photo upload and worker/main-thread preview status, intensity change, reload restores photo, position, text and intensity, corrupt replacement rejected, PNG download. Video Caption Maker: empty export blocked with explanation, still image with chroma key replacement, labels worker/main thread, PNG download, rejects corrupt video and oversized/unsupported files, GIF shown as still first frame and recording disabled, real WebM clip upload, negotiated recording format and extension, records a silent clip with visible status, downloads valid video with matching extension and no audio claim, share fallback. |

## Verification gates

| Gate | Status | Evidence |
| --- | --- | --- |
| Syntax checks and module import checks | Passed | `npm run check`: 103 JS files, 340 references, 72 runtime modules. |
| All seven tools mount and render | Passed | Shell E2E and tool E2E on desktop and mobile; no console/page errors. |
| Every visible control performs a real action | Passed by tests and review | Tool E2E drives each control path; no dead buttons were found. Automated checks cannot prove every visual state, so see the manual checklist. |
| Mobile and desktop navigation | Passed | Shell E2E on both projects; responsive E2E at 320–1440 px. |
| Browser back/forward | Passed | Shell E2E history sequence and aria-current checks. |
| Reload and draft restoration | Passed | Tool E2E for all seven tools; settings reload checks. |
| Unicode transformations and punctuation preservation | Passed | `unicode.test.js`, `tools.test.js`, Font Lab and Symbol Vault E2E. |
| Zalgo intensity bounds | Passed | `unicode.test.js` and Font Lab E2E. |
| Stable chat message IDs and reordering | Passed | `tools.test.js`, Chat E2E. |
| Social-post text wrapping | Passed | `tools.test.js` (emoji-aware truncation) and Post E2E. |
| Seeded aura generation | Passed | `tools.test.js` and Aura E2E. |
| Layer coordinate conversion | Passed | `layers-history-pixels.test.js`, Deep-Fried E2E. |
| Undo/redo behavior | Passed | `layers-history-pixels.test.js`, `tools.test.js`, Deep-Fried E2E. |
| Export fallback selection | Passed | `capabilities-export.test.js`, `share-clipboard.test.js`, share-export E2E, Symbol Vault and Video Caption Maker E2E. |
| Missing browser capabilities | Passed with limitation | Capability unit tests and init scripts for missing/blocked clipboard, share and decoder. Real missing browser engines were not run. |
| Oversized and corrupt uploads | Passed | `media.test.js`, `tools.test.js`, Post/Chat/Fried/Motion E2E. |
| Offline launch after first successful load | Passed | Offline E2E: controlled SW, offline reload, client navigation, deep link and export. |
| Service-worker update behavior | Passed | E2E update flow on a real waiting worker; unit coordinator tests for flush-before-activate and pause-on-failed-save. |
| Reduced-motion and keyboard navigation | Passed | Accessibility E2E; CSS motion rules; focus moves to `h1` after routing; skip link; Escape restores dialog focus. |
| IndexedDB quota failure simulation | Passed with limitation | Integration test raises a real `QuotaExceededError` at a patched IDB transaction boundary and proves error status, retained dirty draft and successful retry. Browser-native disk quota exhaustion was not forced. |
| No horizontal overflow or overlapping sticky controls | Passed | Responsive E2E across widths and routes; sticky header/pin and preview-action overlap geometry. |
| No console errors during normal operation | Passed | Error collectors in shell, settings, responsive, accessibility, share-export and both tool specs assert empty lists. Offline spec asserts no page errors. |

## Failed tests and fixes

The final runs have **0 failed tests**. Failures found and fixed while verifying Phase 2:

1. **Chat reset produced a chat with zero messages.** `normalizeChatState({}, defaults)` used `raw ? [] : base.messages`, and `{}` is truthy, so reset fell back to an empty message list. The fallback now uses `base.messages`, which restores the default four messages and stable IDs. Covered by the Chat E2E reset flow.
2. **Symbol Vault did not show the autosave status row.** The view created a draft session but never appended `session.saveUi.element`, so users got no visible save state and the E2E `waitForSaved` check found no `.save-status`. The status row is now rendered with the tool panels.
3. **Deep-Fried E2E drag hit the sticky header after button clicks scrolled the page.** The test now scrolls to the top before the mouse drag so the layer start point is not covered. This was a test geometry issue; pointer dragging itself worked. The layer list truncates long button labels with an ellipsis, so the test now checks the visible prefix of the restored default caption.
4. **Test expectations corrected to match correct app behavior.**
   - Font Lab's clean preset uses a bold Unicode serif that maps digits as well as letters; the test expected plain `123`. It now expects bold digits `𝟏𝟐𝟑` and still checks that comma and exclamation mark are preserved.
   - Symbol Vault small caps correctly transforms the second line too; the test now expects `ʙᴀꜱᴇᴅ ᴏɴʟɪɴᴇ` instead of plain `based online`.
   - Social Post Studio photo metadata reads `name · W×H px. Stored on this device.`; the test now checks that text instead of a non-existent export-dimensions clause.
5. **Earlier Phase 2 implementation fixes carried into the final run:** missing `DEFAULT_LAYERS` export in `js/tools/fried/state.js`, and old starter tool specs replaced by the seven-tool E2E specs.

Phase 1 fixes that remain in place:

- `fitText` restores the chosen font size before measuring width and ellipsis.
- Copy buttons keep focus after closing the manual-copy dialog by using a re-entry guard instead of disabling the button.
- Test script globs are quoted for Node 24, and fake `File` handling uses the Node global.

## Browser-specific limitations

- Automated browser coverage is **Chromium only** (desktop and Pixel 5 emulation). Firefox and WebKit/Safari were not run in this environment.
- Mobile testing uses Playwright device emulation (viewport, touch, DPR, mobile UA), not a physical Android device or real low-memory pressure.
- `navigator.share`, `navigator.canShare` and the Clipboard API are replaced with init scripts to test unsupported, blocked and cancelled paths. Real native share sheets and OS clipboard permission prompts were not exercised.
- The PWA install prompt (`beforeinstallprompt`) does not fire in headless Chromium, so the Install button's visible flow was not triggered; the default hidden state is tested. iOS Safari has no such event and uses its own Add to Home Screen flow.
- Offline testing uses Playwright `context.setOffline(true)`, not an OS airplane mode or router-level disconnect.
- Service-worker update was verified against a temporary copy of the site with a bumped `CACHE_VERSION` in Chromium. Update checks on other browsers may differ in timing; the user-triggered activation design is shared.
- The browser was not launched with a modified storage quota; quota failure was simulated at the IndexedDB transaction boundary in Node (`fake-indexeddb`).
- Canvas export tests verify PNG signature and plausible size, not pixel-level visual equality across GPUs/rasterizers.
- Fonts are system stacks; text metrics and wrapping differ slightly by platform (Windows/macOS/Linux/iOS/Android).
- Video recording was tested in headless Chromium with a tiny generated WebM clip. Other browsers, codecs and long real-world clips were not tested.
- GIF handling was tested with a small GIF fixture as a still first frame. No animated GIF decoding or export exists.
- Deep-fried and chroma tests ran through the real worker path in Chromium and through unit-level pixel logic. They did not measure frame time or memory on low-end hardware.

## Not physically verified

- Real low-memory or older Android hardware (memory use, frame rate, input latency, real battery impact). Low-performance mode is verified by DOM attribute, CSS and preview scaling logic, not by a hardware profile.
- iOS Safari and Android Chrome on physical devices, including PWA install, standalone display mode, safe-area insets and home-screen launch.
- Desktop Firefox and any Safari version.
- Real camera/gallery file picker and real large photos or videos. E2E uses Playwright `setInputFiles` with a 512×512 PNG and a tiny generated WebM clip.
- Real screen readers (TalkBack, VoiceOver, NVDA) and switch access. Semantics, focus order, live regions and selected-state behavior are tested programmatically.
- Real network sharing (Web Share sheet with files), real microphone/audio behavior and real clipboard permission prompts.
- Real Cloudflare Pages deployment and CDN header behavior; `_headers` and the absence of `_redirects` and `404.html` are checked statically and equivalent headers are sent by the local server.
- Third-party advertisement provider behavior; none is integrated.
- Long-duration multi-tab usage and storage eviction by the browser under pressure.
- Real device orientation changes, background/foreground transitions and touch dragging outside synthetic pointer events.

Use `MANUAL_DEVICE_CHECKLIST.md` for the physical-device verification that remains.

## Remaining risks

- **Service-worker cache freshness:** every deployment that changes shell files must bump `CACHE_VERSION`. Forgetting this leaves returning users on the old cached shell until they clear site data.
- **Update UX depends on autosave:** if IndexedDB is full or blocked, the update deliberately pauses. Users must free space and press Retry save or Update now again; the UI reports this, but stale storage can block updates until resolved.
- **Silent video output:** recording captures only the preview canvas. Users who expect original audio must be told the output is silent; the UI and this report state that, and the app does not claim audio preservation.
- **Video codec and container variance:** MIME negotiation depends on the browser. A browser may record only WebM, only MP4, or nothing. The app labels what it gets, but playback and sharing of recorded files on other devices are unverified.
- **Animated GIFs:** GIFs are still first frames only. Users who expect animated export should use a video clip instead.
- **Deep-fried export cap:** exports cap the long edge at 1600 px. Very large text layers or photos are scaled in the export.
- **Storage eviction and private modes:** Safari and low-storage Android browsers may evict IndexedDB or disable service workers; drafts then cannot restore (the studio shows an error toast and keeps working in-tab, but data may be lost after close).
- **Platform API variance:** Web Share with files, Clipboard API and MediaRecorder vary by browser and require secure contexts/user gestures. Fallbacks are implemented, but real-device behavior is unverified.
- **Text/font metrics across platforms:** canvas wrapping and fit results depend on available system fonts; layouts are tested for fit logic and previews for overflow, but not pixel-identically on every OS.
- **Low-end performance unmeasured:** shared previews use capped DPR, ResizeObserver, rAF scheduling and reduced processing; pixel work moves to a worker when available. No frame-time or memory benchmark was recorded on a low-memory device.
- **Ad integration requires CSP changes:** the strict CSP blocks third-party scripts/styles/connections by design. Connecting an ad network later requires updating `_headers`, the privacy text and likely consent handling; the current reserved slots make no network requests.
