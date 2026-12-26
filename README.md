# Vireo Studio

Vireo Studio is a local-first creative studio PWA. It runs entirely in the browser with plain HTML5, CSS3 and native ES6 modules. There is no frontend framework, no runtime dependency, no CDN, no account, no server code and no backend.

The app contains the Phase 1 production shell and seven creative tools: Font Lab, Symbol Vault, Aura Receipt, Social Post Studio, Chat Meme, Deep-Fried Meme Editor and Video Caption Maker. All work stays on the device unless the user exports or shares it.

## Quick start

Requirements:

- Node.js 20 or newer (tooling and tests only; the app itself needs no Node.js at runtime).
- A current browser.

```bash
npm install          # dev tooling only: tests and icon generation
npm start            # serves the site at http://localhost:3000
```

Use `PORT` and `HOST` to change the local server:

```bash
PORT=4173 HOST=127.0.0.1 npm start
```

Do not open `index.html` through `file://`. ES modules, service workers and IndexedDB need an HTTP origin. The local server in `scripts/serve.mjs` provides SPA history fallback, the production Content-Security-Policy and no-cache headers for `sw.js`.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm start` / `npm run dev` | Serve the static site over localhost. |
| `npm run check` | Syntax-check every JavaScript file and verify local imports and HTML asset references. |
| `npm run test:unit` | Node test runner: unit tests (`tests/unit`). |
| `npm run test:integration` | Node test runner with `fake-indexeddb`: router, tool lifecycle and draft/quota tests. |
| `npm run test:e2e` | Playwright browser tests on desktop and mobile Chromium profiles. |
| `npm run test:fast` | `check` + unit + integration. |
| `npm test` | Everything: `check`, unit, integration and E2E. |
| `npm run seo` | Regenerate `robots.txt` and `sitemap.xml` from `SITE_URL` (environment variable) or `js/config/site.js`. |
| `npm run icons` | Regenerate the PNG app icons from the original SVG source (needs `sharp` and `png-to-ico`, which are not runtime dependencies; install them separately with `npm install --no-save sharp png-to-ico`). |

### First-time browser test setup

```bash
npx playwright install --with-deps chromium
npm test
```

On a standard Linux machine `--with-deps` installs the Chromium system libraries. If you cannot install system packages, install Chromium with `npx playwright install chromium` and provide the libraries yourself. On this project's build VM, Chromium ran with `LD_LIBRARY_PATH` pointing to extracted libraries and `FONTCONFIG_FILE` pointing to a font config; that workaround belongs to the VM, not to the repository.

## Deployment to Cloudflare Pages

The site is static. No build step is required.

1. Connect the repository to Cloudflare Pages.
2. Framework preset: **None**.
3. Build command: leave empty.
4. Build output directory: `/` (repository root).
5. Environment variables: none.

`_headers` sets a strict CSP plus security headers and no-cache rules for `sw.js`. Cloudflare Pages provides the automatic SPA fallback to `/index.html` for deep links such as `/studio/fontlab` or `/studio/fried`. Do not add a catch-all `_redirects` file (it causes an infinite-loop error) and do not add a top-level `404.html` (it disables the automatic fallback).

### SEO metadata and site URL

Every route sets its own title, description, canonical link, Open Graph and Twitter/X card tags at runtime. Settings and not-found routes are `noindex,nofollow`, and `robots.txt` disallows `/settings`. Social and canonical URLs use the production origin when one is configured, otherwise the current page origin.

Set the public origin before a public release in one place:

- Edit `SITE_URL` in `js/config/site.js` to your production origin (for example the Cloudflare Pages project origin, with no trailing slash), and/or
- Run `SITE_URL=<production-origin> npm run seo` to regenerate `robots.txt` and `sitemap.xml` with absolute production URLs.

The committed `robots.txt` and `sitemap.xml` use the documented local default (`http://localhost:3000`) because no production URL is verified in the repository. Do not invent or hard-code a production domain elsewhere. The test command `npm run test:e2e` does not need `SITE_URL`; metadata falls back to the test origin.

**Every deployment must change the version.** Edit `CACHE_VERSION` in `sw.js` (for example `v1.2.0` → `v1.2.1`) whenever HTML, CSS, JavaScript, icons or the precache list change. The new worker installs in the background and waits. The open page shows **A new version is ready** with **Update now**. Activation happens only after all autosave channels flush successfully. If a draft cannot be saved, the update pauses and the user is told why.

## The seven tools

| Studio | Route | What it does | Export |
| --- | --- | --- | --- |
| Font Lab | `/studio/fontlab` | Transform text with Unicode font styles, presets and bounded Zalgo intensity. Keeps punctuation and line breaks. Copy styled text or export a card. | Copy text, PNG card, share sheet or download fallback |
| Symbol Vault | `/studio/symbols` | Copy invisible characters, format a bio with clean line breaks and styles, or copy symbols from a vault. | Copy text, text share, manual-copy fallback |
| Aura Receipt | `/studio/aura` | Generate a deterministic aura reading from subject, vibe, intention and seed. Re-roll changes the seed. Receipt and card layouts. | PNG, share sheet or download fallback |
| Social Post Studio | `/studio/post` | Build a fake social post for Instagram, X/LinkedIn or TikTok with avatar initials or a local photo, caption wrapping and optional credit. | PNG, share sheet or download fallback |
| Chat Meme | `/studio/chat` | Build a fake chat with a contact header, messages, timestamps, typing state and optional wallpaper. Message IDs stay stable through edits and reordering. | PNG, share sheet or download fallback |
| Deep-Fried Meme Editor | `/studio/fried` | Upload a photo, deep-fry it in a worker, stack draggable text layers, nudge with keys or buttons, and undo/redo edits. | PNG up to 1600 px on the long edge |
| Video Caption Maker | `/studio/motion` | Add a caption to a video, GIF or image, optionally replace a green screen, record a short silent clip, or export a still. | PNG still, silent WebM or MP4 clip (negotiated), share sheet or download fallback |

Every visible control performs a real action. No placeholder assets, mock exports or dead buttons exist. Reset asks for confirmation, autosave is debounced per tool, and drafts restore after reload when storage is available.

### Shared behavior

- **Credit tag is off by default.** New drafts start with no credit. A user can turn it on per draft. The Settings credit default also starts off.
- **Media checks.** Images accept PNG, JPEG, WebP, GIF and AVIF types where the browser can decode them. Default limits are 12 MB per image, 8192 px on an edge and 24 megapixels. Video Caption Maker accepts video up to 30 MB, 3840 px on an edge and 12 megapixels. Files are checked by type, extension and size, then decoded shape and dimensions. Bad or oversized files get a clear toast or inline message and do not replace the current media.
- **Storage.** Drafts are stored in IndexedDB. Attachments are stored as Blobs in the `media` store. Temporary object URLs are revoked after use. ImageBitmap handles and canvas resources are closed on route change.
- **Canvas previews.** Previews use a bounded device pixel ratio and a reduced preview source. Exports render separately at full resolution. Text uses one shared emoji-aware wrapping helper, `Intl.Segmenter` when available.
- **Pixel work.** Deep-fried pixels and chroma replacement run in `js/workers/pixel-worker.js` when workers are available. If workers fail or are missing, the same code runs on the main thread. Deep-Fried exports process at a maximum edge of 1600 px.
- **Low-performance mode.** The setting lowers preview canvas resolution, removes blur, glows, shadows and animations, and lowers preview work limits.
- **Pointer input.** Draggable layers use normalized coordinates, pointer capture and pointer cancellation. Deep-Fried restores the pre-drag position on cancel. Keyboard arrows, Shift+arrows and on-screen nudge buttons are alternatives to dragging.
- **Export and share.** Exports create a PNG Blob, then a File. Native file sharing is used only when the browser reports support for files. If sharing is unavailable or blocked, the file downloads and a toast explains why. Progress and failure text are shown in the export status area. Object URLs used for downloads are revoked.
- **Video honesty.** Video clips are recorded from the preview canvas only. They have **no audio track**, and the UI says so in the recording note and result text. The format comes from `MediaRecorder` MIME negotiation. WebM is never labelled MP4; MP4 is used only when the browser reports MP4 recording support.
- **GIF honesty.** Animated GIF export is not implemented. GIF files are shown and exported as a still first frame. The UI says this before and after upload. Only a video clip can be recorded.
- **Safe DOM.** User text and filenames become text nodes through `js/ui/dom.js`. Runtime code uses no `innerHTML`, `outerHTML`, `insertAdjacentHTML` or `document.write`.

## Architecture

```
index.html                 Semantic shell, inline icon sprite, ad containers, live regions
offline.html               Self-contained offline fallback
manifest.webmanifest       Installable PWA manifest
sw.js                      App-shell precache, navigation fallback, explicit updates
_headers                   Cloudflare Pages headers and service worker no-cache rules
css/                       Design tokens, base, layout, components, studio, tools, offline
js/app.js                  Boot, wiring, router, views, service-worker registration
js/core/                   Routes, router, settings store, tool registry, tool lifecycle
js/data/                   Constants, errors, settings schema, migrations, localStorage, IDB, drafts, autosave
js/ui/                     Safe DOM builder, icons, toasts, dialogs, copy fallback, theme, ads, save status, errors
js/utils/                  Capabilities, text layout, canvas, media, export, share, clipboard, formatting, random, unicode, layers, history
js/views/                  Home, settings, privacy, not-found
js/tools/shared/           Controls, text-tool draft session, studio kit, pixel client, pixel ops, credit drawing
js/tools/<id>/             Each tool's state.js, render.js and index.js
js/workers/pixel-worker.js Worker for deep-fry and chroma pixel operations
tests/                     Unit, integration, E2E and helpers
scripts/                   Local server, syntax/import check, icon generation
assets/icons/              Original SVG and generated PNG icons
```

### Tool registry and lifecycle contract

`js/core/tool-registry.js` is the single source of truth for the seven tools: id, name, category, accent, icon and a dynamic `import()` loader. Routes are `/studio/<id>`.

Every tool module default-exports:

```js
export default {
  id: 'fontlab', // must equal the registry id
  async mount(context) {
    // build UI inside context.root, register listeners with context.signal
    // return () => { /* cleanup */ } or { serialize, restore, destroy, ... }
  },
};
```

Each tool implements `mount`, `serialize`, `restore` and `destroy` through its module and draft session. `serialize()` returns `null` when the tool is not mounted. `restore(state)` accepts a saved payload and rejects bad input without throwing. `destroy()` releases listeners, timers, object URLs, bitmaps, media tracks and workers.

`context` includes `root`, `tool` (the registry entry), `signal` (AbortSignal), `navigate`, `settings`, `drafts`, `autosave`, `notify`, `copyFallback`, `confirm` and `capabilities`.

Before mounting the next view, the router flushes every autosave channel, calls the previous tool's cleanup, then aborts its signal. A missing module, a wrong id, a failed import or a bad return value becomes a recoverable error panel with **Try again**. To add a tool:

1. Add its metadata and loader to `js/core/tool-registry.js`.
2. Create `js/tools/<id>/index.js` that follows the contract above.
3. Add the module (and any new shared asset) to `PRECACHE` in `sw.js` and bump `CACHE_VERSION`.

### Persistence

- **Settings:** `localStorage` key `vireo.settings`, envelope `{ "version": 1, "data": { ... } }`. Defaults: theme `system`, low-performance mode off, credit tag off, ads off with slots `{ top: true, inline: true, footer: true }`.
- **Drafts and media:** IndexedDB database `vireo-studio`, version 1. Store `drafts` (keyPath `toolId`) holds `{ toolId, payload: { state }, updatedAt, version }`. Store `media` (keyPath `id`) holds `{ id, blob, createdAt }`.
- **Migrations:** `js/data/migrations.js` upgrades draft schema v0 (`{ values, previewUrl }`) to v1 (`{ state }`) and drops transient fields such as object URLs. Unknown future versions are ignored. Settings use the same envelope approach via `js/data/settings-schema.js`.
- **Autosave:** each studio gets one debounced autosave channel. Status values are `idle`, `pending`, `saving`, `saved`, `error`. Quota errors keep the draft dirty and show **Retry save**. `flushAll()` reports which tools failed and is used before navigation and before service-worker activation.
- **Deletion:** Settings → **Delete all local data** asks for confirmation, clears IndexedDB drafts and media, resets and removes persisted settings, then returns to Home.

### Privacy, ads and CSP

No runtime request leaves the origin: no analytics, no third-party fonts, no external images, no runtime CDN. The privacy screen describes real behaviour and shows runtime capability detection.

Ad container IDs are `ad-slot-top`, `ad-slot-inline` and `ad-slot-footer`. Ads are disabled by default. Enabling ad slots only reveals empty, labelled reserved containers; no ad script is loaded and no ad provider is connected. The production CSP allows scripts, styles and connections from `'self'` only. A future deployment that adds a third-party ad provider must update `_headers` and the privacy text before it can load.

### Themes, accessibility and motion

- **AMOLED dark** is the default appearance; `system` follows `prefers-color-scheme`; the optional light theme uses a warm paper palette. `js/theme-boot.js` applies the saved preference before first paint.
- **Low-performance mode** sets `data-performance="low"`, removes blur, decorative glows, shadows and animations, and lowers preview canvas resolution to save memory and battery.
- **Reduced motion** is respected by CSS media query and disables smooth scrolling and animations.
- **Keyboard:** skip link, native landmarks, visible focus styles, `aria-current` on active navigation, focus moved to the new `h1` after routing, native `<dialog>` focus containment, Escape closes dialogs and returns focus, toasts use polite and assertive live regions. Deep-Fried layers can be moved with arrow keys or nudge buttons. Chat message reorder has up/down buttons.
- **Fallbacks:** object URLs are revoked after use; decode handles are closed on route change; `ResizeObserver` observes preview fit; listeners use `AbortController` signals; clipboard, sharing and canvas failures fall back to a manual-copy dialog or a file download.

### Browser support and limitations

Targets current Chrome, Edge, Firefox and Safari on phones and computers. APIs are feature-detected.

- **Missing IndexedDB:** drafts work in the tab but do not survive reload. The studio shows an error toast and keeps working.
- **Missing `navigator.share` or file sharing:** **Share** downloads the file and shows an explanation. Text sharing uses the native text share sheet when available; otherwise the bio copies with the manual-copy fallback.
- **Blocked or missing Clipboard API:** copy opens a manual-copy dialog with the text selected.
- **Missing service workers:** the app works online only.
- **Missing Web Workers:** pixel operations run on the main thread and the UI labels the mode.
- **Missing `MediaRecorder` or canvas capture:** recording is disabled with an explanation. PNG still export still works when canvas export works.
- **Video recording formats differ by browser.** Chromium commonly negotiates WebM (VP8/VP9). Safari may negotiate MP4. The UI shows the format the browser accepts and never renames WebM as MP4.
- **Codec and playback support differs.** The app does not transcode video. A browser that cannot play an uploaded codec cannot preview or record it.
- **GIF files are still only.** No frame decoding or animated export is performed.
- **Recorded clips are silent.** No audio track is recorded, and the app never claims audio is preserved.
- **System fonts differ.** Canvas text wrapping and fit depend on installed fonts.
- **PNG-only image export.** All still exports are PNG.
- **Ads are placeholders only.** No provider is integrated.

**Notes for users in mainland China and other restricted networks:** the app loads no Google Fonts, no CDN scripts and no third-party resources. Fonts are system font stacks. Once loaded, the app shell works offline. Initial loading and Cloudflare Pages reachability depend on the local network.

### Known limits

- Drafts are per browser profile and device; there is no sync or account.
- IndexedDB and private modes can evict or block local storage. Saved drafts and media may be lost if the browser clears site data.
- Video decoding and recording in the browser can be slow on low-end phones. A 30 second recording cap limits memory use but does not guarantee smooth frame capture.
- Deep-fried exports cap the long edge at 1600 px. Uploaded photos larger than this are scaled in the export, not stored at a smaller size.
- Automated browser tests run on Chromium only. See `TEST_REPORT.md` for the verification record and unverified items, and `MANUAL_DEVICE_CHECKLIST.md` for physical-device checks.

## Manual device verification

`MANUAL_DEVICE_CHECKLIST.md` lists checks for low-end Android Chrome, desktop Chrome, desktop Firefox, iOS Safari, offline reopening, PNG export and sharing, video recording, clipboard fallback, touch dragging, large media rejection, background/foreground transitions and orientation changes. These checks are a checklist only; they were **not** performed on physical devices in this build.

Phase 3 audit, test, performance, compatibility and release records are in `docs/phase-3/`.

## Assets

All graphics are original: the geometric Vireo mark, inline SVG icons and generated PNG app icons under `assets/icons/`. Typography uses system fonts only.
