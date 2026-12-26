# Slice `exportui`: Advanced render, export settings, quality-check fixes

Closes the open items of `BLOCKERS.md` / `WORKFLOW_VERIFICATION.md` (WF-002, EXP-005/006 partly, the journey quality findings). Everything below was run in this worktree; numbers are from those runs. Evidence: `evidence/exportui/`. Harness: `harness/exportui/`, `harness/quality*.{html,tsx,mjs,py}`, `harness/designcollision.mjs`, `harness/stills.mjs`.

## 1. Advanced Mode "Render and download (no AI)"

- `guided/AdvancedRenderPanel.tsx`, rendered under the existing Overlays editor (`AdvancedOverlaySection` in `PersonalizationModal.tsx`). No new modal. The button calls `createFinalVideo({ path: 'branded-render', approveNow: true })`, the same provider path as Simple step 4 (`exportPersonalizedVideo`, auto-download, then the existing "Your Personalized Content Is Ready" view). It reuses the same gates as Simple mode: rights confirmation, unresolved tokens, severe quality warning ("render anyway"), export blockers.
- While an Advanced render runs the editor stays on screen with progress and a **Cancel** button (the full-page progress view had no cancel). `GenerationState.source = 'branded-render'` (optional) tells the modal which path is running.
- **Real Chromium journey** (`harness/exportui/adv-render.mjs`, built on `journey/common.mjs`): Advanced Editing > find my brand (stubbed) > assets auto-assigned > upload source clip > overlays editor > add a design > open the render panel > choose settings > render. Result of the default run: downloaded `personalized-*.mp4`, ffprobe h264 1920x1080, 30 fps, 150 frames, 5.0 s, AAC; `ffmpeg -f null` decode ok; 1,820,910 B; **12 API calls, all local stubs, 0 AI/MuAPI requests, 0 page errors**. Progress ("Rendering... 10%") with Cancel was visible inside the editor (`evidence/exportui/screens/advanced-progress.png`). The remotion.pro licence ping is blocked by the sandbox proxy and is harmless.
- **Cancel**: pressing Cancel at 10% leaves no download, no "Ready" view, and the render button enabled again (`journey-advrender-cancel.json`, 0 AI requests).

## 2. Export settings (Phase 20)

`guided/ExportSettingsPanel.tsx` + `exportPrefs.ts` (local storage `smartvideo.exportPrefs.v1`, optional, saved projects unaffected). Shown in Simple step 4 and in the Advanced panel. `resolveExportOptions` feeds the single render, "export all shapes" and the extra-formats export.

| Control | Wired to | Verified how |
| --- | --- | --- |
| Resolution source / 1080p / 720p | existing `scale` option | 720p runs decode 1280x720; default 1920x1080 |
| FPS 24 / 30 / 60 | `updatePreviewComposition({ fps })` | 24 fps run: 24/1, 150 frames; 60 fps WebM: 60/1, 150 frames |
| Format Auto / MP4 / WebM | `videoCodec` h264 / vp9, buttons disabled with a reason from `probeWebExportSupport` (`canRenderMediaOnWeb` + `getEncodableVideoCodecs`) | MP4 h264 and WebM vp9 decode; the "unsupported" messages are unit tested with a refusing stub (this Chromium supports both) |
| Quality very-low ... very-high | `videoBitrate` (renderMediaOnWeb and canRenderMediaOnWeb) | 720p very-low 474,073 B vs very-high 2,765,660 B, both decode |
| PNG / JPEG still + thumbnail | `captureCompositionFrame` (+ canvas JPEG, `preview/stillFormats.ts`) | png 1920x1080, mjpeg 1920x1080, thumbnail png 480x270, all decode |
| Cancel + progress | provider `cancelExport` | cancel run above |
| Animated GIF | not built | the player's existing GIF preview (3 s, 10 fps, max 480 px, gifenc) is documented in the panel text; it is a preview, not a final export |

Full table with every file in `EXPORT_VERIFICATION.md` (section "Export settings UI").

## 3. Quality-check fixes

### 3a. "Apply safe corrections" darkening text (reproduced, fixed)

Cause: the `text-contrast-bright` fix is a footage-agnostic worst case (white backdrop) and set the text colour to near-black; on dark or busy footage that is worse. Also the low-contrast correction used the mean region luminance.

Fix: `a11y.ts` `text-contrast-bright` no longer recolours: for light text on scrim kinds it sets `scrimStrength` 0.6 (an optional new layer field, floor applied by `withScrimFloor` in `scrim.ts`, used by the composition and by the quality detector); dark text gets no change. `layoutQa.ts` `fixLowContrast` now judges the worst measured cell (`worstCellContrast`, scrim credited as drawn), switches colour only when the result clears 3:1 and improves by 0.5, else raises the scrim floor, else offers nothing.

Chromium proof (`harness/quality.mjs` + `quality-analyze.py`, ffmpeg clips `fixtures/quality-dark.mp4` and `quality-busy.mp4`): the product's own sampler, check and correction code run in the page; the legacy rule is reproduced from the old source; each variant is rendered with `captureCompositionFrame` together with a probe render whose text colour alone differs, so text and background pixels are separated, and WCAG contrast is measured per background pixel from the exported pixels (`evidence/exportui/quality/measure.json`):

| Clip | Variant | Median | p5 | Pixels < 3:1 |
| --- | --- | --- | --- | --- |
| dark | before (white text) | 19.95 | 19.83 | 0% |
| dark | legacy fix (#000000) | **1.06** | 1.03 | **100%** |
| dark | new fix (white + scrim 0.6) | 20.45 | 20.36 | 0% |
| busy | before | 6.95 | 3.69 | 0% |
| busy | legacy fix | 5.11 | 2.82 | 7.6% |
| busy | new fix | 13.20 | 8.88 | 0% |

All assertions in the script hold (legacy lowers contrast, the fix never lowers median or p5, new median >= 3). Unit tests: `a11y.test.ts` (never recolours, raises the band), `layoutQa.test.ts` (4 tests on dark and busy cell data).

### 3b. Collisions inside designs: `design-collision`

`preview/placement/designCollision.ts`: measured DOM text rectangles (Range rects, the `audit.tsx` approach) grouped by `data-remotion-design-id`; design text vs design text, vs the customer's overlay text, vs an ordinary picture (logo). Skipped: faded text (<0.4 opacity), editor handles, near-full-frame pictures, a design's echo copies of the same words and per-letter spans of one design. Issue code `design-collision`, severity `adjust`, `fixable: false`, with a suggested fix in the message ("Move your layer away from the design, shorten the text, or choose another design"); **nothing is moved automatically** (help text says so). `guided/useDesignCollisions.ts` polls the preview stage every 600 ms and accumulates what the shown frames reveal; `useLayoutQuality` merges the issues into the panel.

Chromium proof (`harness/designcollision.mjs`, 12 production designs mounted in the production Player, frame 45, `evidence/exportui/design-collision-chromium.json`): with the customer headline hidden or at the top of the frame, 0 collisions in all 24 cases; with the headline in the middle of the frame, collisions were reported for 7 of the 12 designs (`brush-stroke-reveal`, `glitch-text`, `gradient-text-sweep`, `kinetic-word-stack`, `rve-animated-text`, `rve-popping-text`, `rve-slide-text`), none for `lower-third`, `animated-headline`, `promo-cta`, `text-mask-reveal`, `neon-sign` (their text sits elsewhere in the frame). An earlier run flagged designs' own echo copies and letter spans; that false positive was fixed and unit tested. The first-frame counts were not compared against pixel overlap in the export.

## Unit tests

New: `designCollision.test.ts` (8), `exportPrefs.test.ts` (6), `exportSettingsAndAdvancedRender.test.tsx` (9), `webExport.scale.test.ts` (+2), `layoutQa.test.ts` (+4), `a11y.test.ts` (1 replaced). Full `npx vitest run src/features/personalization`: 588 files, 5953 tests passed, 10 skipped, 0 failed. `eslint src --quiet` clean for `src/features/personalization`; `npm run check:docs` up to date. The first full run found 11 failures I had caused (a source-scan test in `webExport.test.ts`, jsdom mocks without project settings in the new panel, `Range.getClientRects` missing in jsdom); all fixed before this run.

## NOT done / limits

- Animated GIF is not a final-export format.
- FPS keeps the frame count (existing "Smoothness" semantics), so the clip length in seconds changes.
- Library animations force full-size output; `videoBitrate` is not forwarded to that second pass.
- Design collisions are only seen on frames the preview has shown while the page is open, from the current DOM; designs with long hidden phases can be missed. The clean-state check is `jsdom` + 12 designs in Chromium, not all designs.
- The mean-based low-contrast detector is unchanged; only the corrections use the worst cell. Busy-footage evidence is a synthetic ffmpeg test pattern, not real footage.
- Journey photos are git-ignored (`*.jpg`); `harness/exportui/make-fixtures.sh` generates stand-ins (not the originals used for the runs).
- Chromium 158 only; Firefox/Safari not run. The disabled "unsupported format" state was not seen in a real browser (this one supports MP4 and WebM).
