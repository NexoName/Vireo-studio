# Phase 3 Browser Compatibility Report

Date: 2026-12-26

## Verified in this environment

| Browser / engine | Status | Evidence |
| --- | --- | --- |
| Desktop Chromium (Playwright Chromium 1260, 1280×900) | Tested, passed | 23 E2E scenarios, 19 integration, 99 unit. No console/page errors in normal use. |
| Mobile Chromium emulation (Pixel 5 profile, 393×851, touch, DPR 2.75) | Tested, passed | Same 23 E2E scenarios. Uses emulated touch, not a physical device. |
| Desktop Firefox | **Not verified** | Engine not installed in this environment. Feature detection and fallbacks are shared with Chromium. |
| Safari / WebKit (macOS, iOS) | **Not verified** | Engine not installed in this environment. |
| Samsung Internet | **Not verified** | Chromium-based, but not run on a real device. |
| Chrome Android on a physical phone | **Not verified** | Only Playwright Pixel 5 emulation was run. |
| PWA install prompt | **Not verified** | `beforeinstallprompt` does not fire in headless Chromium; only the default hidden Install button is tested. |

## Feature detection and fallback behaviour

| Feature | Detection | Fallback when missing or blocked | Verification |
| --- | --- | --- | --- |
| Web Share (text) | `typeof navigator.share === 'function'` | Symbol Vault copies text and explains why | Unit tests and Symbol Vault E2E |
| Web Share (files) | `navigator.share` + `canShare` + real `File` probe; `canShare` must return true for a PNG | Share downloads the file and shows an explanation toast; blocked share sheet downloads and reports the block | Unit tests, share-export E2E, Symbol Vault and Video E2E |
| Clipboard API | `navigator.clipboard.writeText` present | Manual-copy dialog with selected text; Escape closes and returns focus | Unit tests and accessibility E2E |
| Canvas 2D export | `document.createElement('canvas').getContext` and `canvas.toBlob` | Typed `ExportError` message in status area; share/download fallbacks | Unit tests and tool E2E |
| Web Workers | `typeof Worker === 'function'`, runtime error handling | Same pure pixel functions run on the main thread; UI labels `main thread` | Unit pixel tests and Deep-Fried / Video E2E |
| OffscreenCanvas / `createImageBitmap` | Capability snapshot and runtime detection | Decode falls back to `HTMLImageElement` with a revoked object URL; preview uses normal canvas | Unit media tests |
| Video encoding (`MediaRecorder` + `canvas.captureStream`) | Both checked; MIME negotiated through `MediaRecorder.isTypeSupported` in a fixed candidate order (MP4 H.264, MP4, WebM VP9, WebM VP8, WebM) | Record button disabled with an explanation; PNG still export stays available; WebM is never labelled MP4 | Unit negotiation tests and Video E2E |
| GIF processing | Treated as still image from first frame | UI states before and after upload that animated GIF export is not available; recording disabled for GIF | Video E2E |
| File System Access API | Not used | Exports use an object-URL download anchor, then share, then manual tab open | Unit export tests and E2E |
| PWA installation | `beforeinstallprompt` listener; button stays hidden unless the event fires | Users can still use the site and browser menu install (iOS: Add to Home Screen) | Static manifest tests; install flow unverified |
| Service workers | `navigator.serviceWorker.register` in try/catch | App works online only if registration fails | Unit update tests and offline E2E |
| IndexedDB | Existence check and typed errors | Studio works in the tab; save status shows error and retry; Home explains drafts are unavailable | Integration tests and Home view code |
| localStorage | Probe write/remove | Settings work in memory for the tab and a toast explains they were not saved | Unit settings tests |
| `navigator.share` cancellation | `AbortError` handled as cancelled | No false success; status says sharing cancelled | Unit tests |

## Known browser limitations

- **Video containers and codecs differ.** The app records only what `MediaRecorder` reports as supported. Chromium commonly negotiates WebM; Safari may negotiate MP4. Playback of a recorded clip on a different browser or device is not guaranteed. Uploaded codecs must be playable by the current browser; the app does not transcode.
- **Silent clips only.** The recorder takes the canvas capture stream only. No audio track is recorded or claimed.
- **Animated GIFs** are shown and exported as a still first frame.
- **System fonts differ** by platform, so canvas text wrapping and fit can vary slightly. All exports are PNG.
- **Secure context required** for service workers, clipboard writes and file sharing. The app must be served over HTTPS (Cloudflare Pages) or localhost.
- **Canvas/GPU differences** may change anti-aliasing; tests check PNG signatures and plausible sizes, not pixel-identical output across engines.
- **iOS Safari** has no `beforeinstallprompt`; installation uses the browser share menu. Standalone safe-area spacing is unverified.
- **Samsung Internet** is not verified; its Chromium engine should follow the Chromium paths, but this has not been run.

The manual checks for unverified browsers are in `MANUAL_DEVICE_CHECKLIST.md` sections 3 and 4 and in `docs/phase-3/release-checklist.md`.
