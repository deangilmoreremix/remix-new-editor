# Smart Video Viral Viewers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every picture in Smart Video Viral opens a viewer with the approved buttons. Videos get no new viewer or buttons, but their dead clicks and card buttons are fixed (decided 2026-12-28).

**Architecture:** `MediaDetailView` stays the two-column shell. Images get a new "image stage" in its left column (view tools, editing tools, full screen); the right column takes the existing result bar plus viral actions. `SmartVideoViral` opens it from one `openViewer(item)` function.

**Tech Stack:** Vanilla JS, React only to mount the existing `ImageEditorModal`, Vitest (jsdom).

**Spec:** `docs/superpowers/specs/2026-12-28-viral-viewers-design.md`

**Scope:** Images only, in remix-new-editor (smartvid.app). Video changes are limited to those fixes. GO-Viral (OpenHiggsBolt) gets its own plan once this one works.

## Global Constraints
- No video controls on images.
- Button labels verbatim: Improve Picture, Zoom & View, Info, Full screen, Exit full screen, Fit, 100%, Flip, Edit with AI, Remove Background, Before / After, Crop, Restore Original, Download image, Get link, Publish to Social, Personalize, Video Pages, Create This Style, Regenerate, Save to Assets, Source, Edit image ▾.
- Before / After and Restore Original only after an edit. Source only with an http(s) source link. No Delete on feed items.
- Edits never change the original URL; Restore Original returns to it.
- Nothing paid runs without the person pressing the button for it.
- Existing `MediaDetailView` callers look and behave as before unless they pass `imageTools: true`.
- PR base `develop`; `npm run lint` and `npm run build` pass first; no GitHub Actions. No PR unless asked.

## Review Focus
1. A picture on a host that blocks reading it: editing tools say so in a toast; viewing and zoom still work (Task 3).
2. Previous/next while an edit is running: the result must not land on the other picture (Task 3).
3. String ids (`seedance-1402`): every card button works (Task 1).
4. A broken `previewUrl`: fall back to `sourceUrl`, never a blank popup (Task 5).
5. Esc in full screen leaves full screen only; a second Esc closes (Task 2).

---

### Task 1: Fix the dead clicks and ids

**Files:** Create `src/lib/viral/findItem.js`; Modify `src/components/SmartVideoViral.js`; Test `src/lib/viral/__tests__/findItem.test.js`

**Interfaces:** Produces `findItem(list, id) -> item | undefined` (compares `String(imglumeId)`).

- [ ] Write the failing test
```js
import { findItem } from '../findItem.js';
const list = [{ imglumeId: 'seedance-1402' }, { imglumeId: 7 }];
it('matches string and numeric ids', () => {
  expect(findItem(list, 'seedance-1402')).toBe(list[0]);
  expect(findItem(list, '7')).toBe(list[1]);
  expect(findItem(list, null)).toBeUndefined();
});
```
- [ ] `npx vitest run src/lib/viral` → FAIL (module missing)
- [ ] Implement; replace every `parseInt(...)` id lookup (play, copy, create style, view full, trending rail) with `findItem`; remove `pointer-events: none` from `.smart-card-media.is-playing .smart-play-toggle`
- [ ] Run → PASS; commit `fix(viral): card buttons work for text ids`

### Task 2: Image stage - view tools and full screen

**Files:** Create `src/components/viewer/imageStage.js`, `src/styles/image-stage.css`; Test `src/components/viewer/__tests__/imageStage.test.js`

**Interfaces:**
- Consumes `normalizeView, buildTransform, buildFilter, nextZoomStep, actualSizeZoom, clampPan, PICTURE_CONTROLS, PICTURE_PRESETS` from `src/lib/playback/viewAdjust.js`
- Produces `createImageStage({ url, alt, width, height }) -> { el, setUrl(url), getUrl(), toolRow, isFullscreen(), exitFullscreen(), destroy() }`. `toolRow` is the empty container Task 3 fills.

Toolbar above: Improve Picture (panel of `PICTURE_PRESETS` + `PICTURE_CONTROLS` sliders), Zoom & View (panel: fit/fill), Info (size, file type, host), Full screen. Below: − Fit 100% + ↺ ↻ Flip. Zoomed pictures drag to pan. Full screen uses a CSS class on `el` (works on phones without the Fullscreen API).

- [ ] Write the failing tests
```js
const s = createImageStage({ url: 'https://x.test/a.jpg', alt: 'a' });
const btn = (n) => s.el.querySelector(`[data-tool="${n}"]`);
const img = s.el.querySelector('img');
it('zooms, rotates, flips and resets', () => {
  btn('zoom-in').click();  expect(img.style.transform).toContain('scale(1.25');
  btn('rotate-right').click(); expect(img.style.transform).toContain('rotate(90deg)');
  btn('flip').click(); btn('fit').click(); expect(img.style.transform).not.toContain('scale(1.25');
});
it('has no video controls', () => expect(s.el.querySelector('video, [data-tool="play"]')).toBeNull());
it('Esc leaves full screen and stops there', () => {
  btn('fullscreen').click(); expect(s.isFullscreen()).toBe(true);
  const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  s.el.dispatchEvent(e); expect(s.isFullscreen()).toBe(false); expect(e.defaultPrevented).toBe(true);
});
```
- [ ] Run `npx vitest run src/components/viewer` → FAIL; implement; → PASS; commit

### Task 3: Image stage - editing tools

**Files:** Create `src/components/viewer/imageEdits.js`, `src/components/viewer/aiEditorHost.jsx`; Test `src/components/viewer/__tests__/imageEdits.test.js`

**Interfaces:**
- Consumes `removeBackgroundBlob(blob)` (`lib/freeImageEdit/removeBackground.js`), `loadImageBlob(url)` and `cropAssetToAspect(url, aspect)` (`features/personalization/shared/personalization/`), `BeforeAfterSlider`, `ImageEditorModal` (`onApply(result)` gives `result.dataUrl`)
- Produces `attachImageEdits(stage, { toast, deps }) -> { reset(), destroy() }`; `openAiEditor({ url, name, onApply }) -> close()`

Buttons in `stage.toolRow`: Edit with AI, Remove Background, Before / After, Crop (16:9, 9:16, 1:1), Restore Original.

- [ ] Write the failing tests (inject `deps.removeBackground`, `deps.loadBlob`)
  - `before/after and restore are hidden until an edit` → both `hidden === true`, then `false`
  - `restore returns the original url` → `stage.getUrl()` equals the start URL
  - `unreadable picture says so` → `loadBlob` rejects; toast `"This picture's site does not allow editing it here."`; URL unchanged
  - `a late result is dropped after the picture changes` → call `reset()` + `stage.setUrl(other)` before resolving; `getUrl()` equals `other`
- [ ] Run → FAIL; implement; → PASS; commit

### Task 4: Actions in the detail column

**Files:** Modify `src/components/MediaDetailView.js`; Create `src/components/viewer/imageActions.js`; Test `src/components/viewer/__tests__/imageActions.test.js`, extend `src/components/__tests__/MediaDetailViewSharedViewer.test.js`

**Interfaces:**
- `MediaDetailView` gains option `imageTools: boolean` (default false): for images it mounts `createImageStage` + `attachImageEdits`; Esc and arrow keys respect a full-screen stage; gallery navigation calls `reset()` then `setUrl()`
- Consumes `createResultBar({ url, kind: 'image', title, extraActions })` (`components/studio/resultBar.js`; gives Download image, Get link, Publish to Social), `openPersonalization` (`features/personalization/mount.jsx`), `openVideoPages(entry)` (`components/VideoPagesButton.js`), `stageStudioPrefill`, `openPhotoEditor({ imageUrl, title })` (`components/photo-editor/index.js`), `saveAsset(file, authContext, meta)` (`lib/assetLibrary.js`)
- Produces `buildImageActions({ item, getUrl, sourceUrl, onCreateStyle, toast, deps }) -> { element, actions }`

Order: Download image, Get link, Publish to Social, Personalize, Video Pages, Create This Style, Regenerate, Save to Assets, Source, Edit image ▾ (Photo Editor; Image Studio). Regenerate stages the prompt in Image Studio and generates nothing.

- [ ] Write the failing tests
  - labels equal the list above in order (with a source URL)
  - no `Source` when `sourceUrl` is `''` or `javascript:alert(1)`; never `Delete`
  - `regenerate` calls `stageStudioPrefill` with `{ route: 'image', prompt, autoGenerate: false }`
  - after an edit (`getUrl()` returns `data:`), `Get link`, `Video Pages` upload the edited picture via `deps.uploadEdited(dataUrl) -> httpsUrl`; if that fails they toast and do nothing
  - `MediaDetailView` without `imageTools` renders a plain `<img>` as before
- [ ] Run → FAIL; implement (first read how `resolveIdentity` is fed in `lib/muapiStudioMedia.js` and reuse it for `saveAsset`); → PASS; commit

### Task 5: Open it from Smart Video Viral

**Files:** Create `src/components/viewer/openViralViewer.js`; Modify `src/components/SmartVideoViral.js`; Test `src/components/viewer/__tests__/openViralViewer.test.js`

**Interfaces:** Produces `openViralViewer(items, index, { onCreateStyle, toast }) -> MediaDetailView`. The delegated click covers video cards too and calls the current `openVideoModal`; `openViralViewer` handles image items only. Passes `imageTools: true` and `galleryItems`, `onNavigate`, `relatedItems` (up to 4 sharing a category).

- [ ] Write the failing tests
  - image item opens with `imageTools` and counter `1 / 2`; next shows the second item's title and prompt
  - a video item is ignored (returns `null`)
  - `error` on the image switches `src` to `sourceUrl`
- [ ] Implement; in `SmartVideoViral.js` add one delegated click on the grid and trending rail that opens the viewer for the card (ignoring `button, a`), passing the list as filtered and sorted; `View Full Prompt` opens the same viewer and calls `revealPrompt()`
- [ ] Run `npx vitest run src/components/viewer src/components/__tests__` → PASS; commit

### Task 6: Verify and document

**Files:** Modify `src/data/askKb/<viral route>.json` (find the route in `src/lib/studioRoutes.js`)

- [ ] Add the viewer to the guide; `npm run docs:studios`
- [ ] `npm run lint && npm run build` → both exit 0
- [ ] Run the dev server and check in a real browser at desktop and 390px widths: one image per source; every button; full screen; screenshots for the person. Do not press paid actions.
- [ ] Commit and push to `claude/serene-cray-wy0fag`
