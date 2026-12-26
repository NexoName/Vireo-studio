# Manual Device Verification Checklist

Status: **not performed on physical devices.** This list is for a person with real hardware. Automated checks cover desktop and mobile Chromium profiles only. See `TEST_REPORT.md` for what was and was not tested.

Use a fresh browser profile or clear site data before starting. Load the deployed HTTPS site (not `file://`). Check one tool at a time and note the device, OS version and browser version.

## 1. Low-end Android Chrome

- [ ] Install or open the site on a low-end Android phone with limited RAM.
- [ ] Turn on Low-performance mode in Settings.
- [ ] Open each of the seven tools from Home. Each view loads without a blank screen or error panel.
- [ ] Type in Font Lab and Social Post Studio. Typing stays responsive.
- [ ] Upload a typical camera photo in Deep-Fried Meme Editor. Preview processing finishes with a visible status and no crash.
- [ ] Upload a 30 MB-class video in Video Caption Maker. The preview plays muted and captions stay legible.
- [ ] Rotate the device while a tool is open. Layout reflows without clipped buttons.
- [ ] Background the browser for one minute, then return. The draft is still present and no stale recording or animation loop restarts.
- [ ] Close the tab, reopen the site, and check that the last draft restores.

## 2. Desktop Chrome

- [ ] Load the site on current desktop Chrome.
- [ ] Open all seven tools and confirm each visible control does something real.
- [ ] Font Lab: type mixed letters, digits, punctuation, emoji and a new line. Switch styles and presets. Copy and export a PNG card.
- [ ] Symbol Vault: copy an invisible character, format a bio, copy it, and use Share bio.
- [ ] Aura Receipt: change subject, vibe, intention and format. Re-roll, reload and confirm the same seed restores the same reading. Export a PNG.
- [ ] Social Post Studio: switch platforms, wrap a long caption, add and remove a photo, export a PNG.
- [ ] Chat Meme: edit, reorder, add and delete messages. Reload and confirm order and message IDs stay the same. Export a PNG.
- [ ] Deep-Fried Meme Editor: drag a layer with the mouse, cancel with Escape or by dragging out and releasing outside, and confirm cancel restores the previous position. Use arrow keys and nudge buttons. Undo and redo. Deep-fry a photo and export a PNG.
- [ ] Video Caption Maker: add a still, a video and a GIF. Confirm the GIF is described as a still first frame and the record button is disabled for GIFs and stills. Record a clip and confirm the result says it is silent.
- [ ] Open DevTools Console during normal use on every tool. There are no console errors.

## 3. Desktop Firefox

- [ ] Load the site on current desktop Firefox.
- [ ] Open all seven tools. Note any missing capability message instead of a blank control.
- [ ] Check whether Web Workers are used for Deep-Fried and green-screen previews. If not, confirm the main-thread fallback works and is labelled.
- [ ] Font Lab, Symbol Vault, Aura, Post and Chat: copy, reload, restore a draft, export a PNG.
- [ ] Deep-Fried: drag, cancel, undo/redo, upload photo and export PNG.
- [ ] Video Caption Maker: check whether video playback and `MediaRecorder` are supported. If recording is unsupported, confirm the disabled state and explanation; PNG still export still works.
- [ ] Confirm Share falls back to a download when file sharing is unsupported.
- [ ] Check the Console for errors.

## 4. iOS Safari

- [ ] Load the site on current iOS Safari (iPhone and, if possible, iPad).
- [ ] Open each tool in portrait and landscape. Controls are reachable and the page does not scroll sideways.
- [ ] Check safe-area spacing around the sticky header and bottom controls in standalone home-screen mode.
- [ ] Upload photos from the photo library in Social Post Studio, Chat Meme, Deep-Fried and Video Caption Maker.
- [ ] Confirm video recording is either supported with MP4 or disabled with a clear explanation. Confirm WebM is never shown as MP4.
- [ ] Check clipboard copy. If the Clipboard API is blocked, the manual-copy dialog opens with selected text.
- [ ] Use the iOS share sheet with a PNG. Cancel once and confirm the app does not report a false success.
- [ ] Rotate while editing. The draft stays intact.
- [ ] Send the app to the background during a recording if recording is enabled. Confirm recording stops safely at the limit or on return.

## 5. Offline reopening

- [ ] Load the site online once and wait for the service worker to control the page.
- [ ] Open a tool, then turn on airplane mode.
- [ ] Reload the page. The shell opens.
- [ ] Hard-navigate to `/studio/fried`. The app opens from the offline cache.
- [ ] Edit text and export a PNG offline.
- [ ] Deploy a new version while online. The page shows the update toast and does not reload until **Update now** is pressed.
- [ ] If draft saving is blocked, confirm the update pauses and explains why.

## 6. PNG export and sharing

- [ ] On desktop Chrome, download a PNG from every image tool. Each file opens as a PNG and has a sensible size and name.
- [ ] On Android Chrome and iOS Safari, use Share with a PNG. Confirm the native share sheet opens with the file.
- [ ] Cancel the share sheet. Confirm the app does not claim the file was shared.
- [ ] Use a browser with no file sharing. Confirm the file downloads and an explanation toast appears.
- [ ] Check the credit tag. New drafts have it off. When turned on, it appears in the export.

## 7. Video recording

- [ ] Use a real video clip in Video Caption Maker. Confirm preview playback is muted and captions stay in sync with the frames.
- [ ] Start recording. The button changes to Stop and a timer or status is visible.
- [ ] Stop before 30 seconds. The result shows the negotiated format and says silent with no audio track.
- [ ] Record for the full 30 seconds. Recording stops by itself and the result is still downloadable.
- [ ] Download and play the clip in a separate player. Confirm the picture has the caption and the file has no audio track.
- [ ] Deny or block recording capability if the browser allows it. Confirm the app shows an explanation and keeps PNG export available.
- [ ] Try a WebM clip in Safari and an MP4 clip in Firefox. Note whether preview and recording work or produce a clear error.

## 8. Clipboard fallback

- [ ] Copy text in Font Lab and Symbol Vault with clipboard permission granted. The copied text matches the preview.
- [ ] Block clipboard permission in the browser or open the site in a context where `writeText` fails.
- [ ] Press Copy. The manual-copy dialog opens with the full text selected.
- [ ] Press Escape. The dialog closes and focus returns to the Copy button.
- [ ] Copy an invisible character and paste it into a notes app. Confirm the characters are present even if they look blank.

## 9. Touch dragging

- [ ] In Deep-Fried Meme Editor, drag a text layer with one finger. The layer follows the finger without scrolling the page.
- [ ] Drag with a second finger touching the screen. Only the first pointer moves the layer.
- [ ] Start a drag, then cancel it with the system back gesture or by interrupting with a call/notification if possible. The layer returns to its pre-drag position.
- [ ] Use the nudge buttons and the keyboard arrows (with an external keyboard if available) as alternatives.
- [ ] Confirm touch drag does not open a text selection or the browser context menu.

## 10. Large media rejection

- [ ] Try an image over 12 MB in Post, Chat, Deep-Fried or Motion. A clear message says it is too large; the previous media stays.
- [ ] Try a video over 30 MB in Video Caption Maker. It is rejected with a clear message.
- [ ] Try a file with a wrong extension or MIME type. It is rejected with a clear message.
- [ ] Rename a text file to `.png` and upload it. It is rejected after decode checks; the app does not crash.
- [ ] Try a very large image within the byte limit but over 24 megapixels or 8192 px on an edge. It is rejected with a dimension message.
- [ ] After each rejection, confirm the existing draft media is unchanged and export still works.

## 11. Background/foreground transitions

- [ ] Start video playback in Video Caption Maker, then switch apps for 30 seconds and return. Playback does not keep running invisibly or drain battery.
- [ ] Start a recording, background the browser briefly and return. Recording stops safely or continues to the 30 second cap; the app does not hang.
- [ ] Open another tab, edit a draft in the first tab, return and wait for autosave. The status reaches saved.
- [ ] Lock the phone screen and unlock. No blank canvas, frozen preview or duplicated controls appear.
- [ ] Close and reopen the installed PWA. Drafts restore.

## 12. Orientation changes

- [ ] On a phone, open each tool in portrait and rotate to landscape.
- [ ] The preview canvas resizes without stretching or blurring beyond the expected preview resolution.
- [ ] Draggable layers keep their normalized positions after rotation.
- [ ] Sticky header and preview actions do not overlap the canvas or each other.
- [ ] No horizontal overflow appears in either orientation.
- [ ] On a tablet, repeat with split-screen resize if supported. The layout adapts without clipping.

## Notes to record

For every failed check, record:

- Device model, OS version and browser version.
- Tool and route.
- Steps to reproduce.
- What you expected and what happened.
- Console or network messages if available.
- Whether the draft survived reload.
