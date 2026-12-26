# Phase 3 Performance Report

Date: 2026-12-26
Target: low-end Android phones with about 2 GB RAM, plus current desktop browsers.

## Measurement limitations

All numbers below come from headless Chromium on the build VM (desktop 1280×900 and Playwright Pixel 5 emulation, 393×851, DPR 2.75). They are **not** physical-device benchmarks and do not measure real low-memory pressure, thermal throttling, battery or GPU frame rate. No frame-rate or benchmark claim is made for low-end hardware.

## Measured values

### Static asset budget (repository files)

| Item | Measured |
| --- | --- |
| Runtime JS modules | 73 files, 459.2 KB uncompressed |
| Largest JS modules | `js/tools/motion/index.js` 53.8 KB, `js/tools/fried/index.js` 40.2 KB, `js/tools/chat/index.js` 26.4 KB, `js/tools/post/index.js` 22.2 KB |
| CSS | 8 files, 61.5 KB uncompressed |
| Icons | 7 files, 228.1 KB |
| Service worker precache | 90 files, 762.9 KB uncompressed |

The server sends no compression; Cloudflare Pages normally compresses text assets at the edge. These values are file sizes, not transfer sizes.

### Home page load (local static server, headless Chromium, `networkidle`)

| Profile | DOMContentLoaded | Load | Resources | Transfer | JS heap |
| --- | --- | --- | --- | --- | --- |
| Desktop 1280×900 | 307 ms | 308 ms | 42 | 187 KB | 9.54 MB |
| Pixel 5 emulation | 261 ms | 262 ms | 42 | 187 KB | 9.54 MB |

Local loopback transfer times are lower than real mobile networks. They show the shell is small and makes no third-party requests.

### Tool route cold load (full navigation, `networkidle`, includes a lazy module import)

| Tool | Desktop | Pixel 5 emulation |
| --- | --- | --- |
| Font Lab | 959 ms | 934 ms |
| Symbol Vault | 770 ms | 771 ms |
| Aura Receipt | 792 ms | 720 ms |
| Social Post Studio | 789 ms | 768 ms |
| Chat Meme | 800 ms | 716 ms |
| Deep-Fried Meme Editor | 879 ms | 782 ms |
| Video Caption Maker | 748 ms | 725 ms |

Each value includes the Playwright `networkidle` wait (about 500 ms of idle time). It is not a first-interactive benchmark.

### Preview canvas resolution (bounded DPR)

Canvas backing-store size on the default state:

| Tool | Desktop | Pixel 5 | Low-performance Pixel 5 |
| --- | --- | --- | --- |
| Font Lab / Post / Chat | 417×521 | 630×788 | — |
| Aura Receipt | 417×579 | 630×875 | — |
| Deep-Fried | 417×417 | 630×630 | 315×315 |
| Video Caption Maker | 417×235 | 630×354 | — |

Low-performance mode on Pixel 5 reduces the Deep-Fried preview from 630×630 to 315×315, 4× fewer pixels. Desktop DPR is 1, so the desktop preview size is unchanged by the DPR cap; low-performance mode still removes blur, glow, shadow and animation through CSS.

### Memory-related checks observed

- After visiting all seven tool routes in sequence, the document contained 1 canvas and the JS heap stayed around 9.54 MB on both profiles. The router destroys each tool before mounting the next, so preview canvases and workers do not accumulate.
- No console or page errors occurred during the measurement run.
- Low-performance mode cut the preview backing store by 4× on the high-DPR mobile profile.
- Worker pixel operations are created on demand and terminated on route leave; the media element, object URL, ImageBitmap and capture track are released in tool cleanup.

## Memory and resource practices verified in code

1. Tools are lazy-loaded with dynamic `import()` from `js/core/tool-registry.js`. Only the active tool module is loaded.
2. One tool is mounted at a time. The router flushes autosave, calls `destroy()`, then aborts the route signal before mounting the next view.
3. Pixel work runs in `js/workers/pixel-worker.js` when available, with a main-thread fallback. The worker is created on first request and terminated on `destroy()`.
4. Full-resolution export canvases are created only on export, then `releaseCanvas()` sets width and height to 0 and the tool returns the Blob.
5. Previews use `paintPreview()` with a capped device pixel ratio and a bounded preview source: Deep-Fried uses a reduced preview edge (`PREVIEW_MAX_EDGE`, lower in low-performance mode); Video Caption Maker processes chroma at a bounded preview edge and exports stills at source dimensions.
6. Blobs are stored in IndexedDB; temporary object URLs are revoked after decode or download.
7. ImageBitmap handles are closed on replace, remove, reset, restore and destroy.
8. Video sources pause and clear `src` on cleanup; capture stream tracks are stopped; a 30 second recording cap limits clip memory.
9. Multiple heavy operations are guarded per tool: upload busy flags, export busy flags, chroma/fry tokens discard stale async results, and controls are locked while a source is loading or a recording is running.
10. Canvas rendering is scheduled through `requestAnimationFrame` and ResizeObserver, not per input event, and preview actions fit without layout shifts at 320–1440 px (responsive E2E).
11. Reduced-motion OS preference and low-performance mode both disable animation, smooth scrolling and decorative effects.

## Changes in Phase 3

- Video Caption Maker now handles `visibilitychange`: if the page is hidden during recording, it stops the recording safely; otherwise it pauses video playback, which stops the render loop. This prevents hidden playback and recording from continuing in the background.

No other runtime performance changes were needed; the Phase 2 architecture already used lazy modules, capped preview resolution, workers, release helpers and reduced-motion/low-performance modes.

## Still unverified

- Real memory use and GC behaviour under Android low-memory pressure.
- Frame time during chroma-keyed video preview on real low-end devices.
- Thermal and battery impact of long recordings or large photos.
- Transfer size and cache behaviour behind Cloudflare Pages.
