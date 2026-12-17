# Slice text4: true text stroke everywhere, Simple Mode fixes, picture-in-picture from a local file

Branch `worktree-agent-ae155c24bf2568b11`. Remotion stays 4.0.540. No server rendering, no paid or AI calls. Evidence is in `evidence/text4/`. The matrix files were not touched (proposed row changes are at the end).

## 1. True SVG text stroke for word-entrance, stagger, RTL, justified and CTA text

Implemented (`preview/OutlineStrokeUnderlay.tsx`, `MotionText.tsx`, `PersonalizationComposition.tsx`, `textStyle.ts`, `guided/OverlayEditor.tsx`):
- Static RTL rows (Arabic, Hebrew) use the true stroke (`direction="rtl"`, anchor swapped).
- Word-entrance, stagger (word, char, line) and justified paragraphs draw one SVG per word/character inside the animated span, so the stroke moves with the unit. One drop-shadow filter sits on the underlay host (per-unit filters made the exporter drop later characters: 18 of 24 stroked).
- CTA pill text is stroked as centred rows under the label; the label's own text-shadow ring is skipped when the stroke is on.
- The still editor (`OverlayEditor`) uses the same stroke for RTL, justified and CTA.
- The ring (`outlineUnderlayCss`) stays as the fallback for mixed-direction text and for old paths; saved projects load unchanged (no new fields).

Verified in real Chromium, live Remotion Player vs exported frame (`harness/stroke2check.mjs`, `stroke2-verify.py`): 64 of 64 checks passed over word-slide-up, word-fade, stagger-char/word/line, RTL Arabic and Hebrew (static, word, char), justified (Latin and Arabic), CTA (Latin, shadow, Arabic), at an entrance frame (5) and a settled frame (90). Examples: word-slide-up@90 whole-frame blurred MAD 0.58, stroke 0.06 em x 108 px = 6.5 px, p95 6.71 px; rtl-ar static MAD 0.37; cta-ar MAD 0.149. Thresholds are mine: blurred MAD <= 1.0, text region MAD <= 6, stroke p95 within 1.5 px of the radius, spikes <= 12, holes < 2%. Sheet: `evidence/text4/stroke/preview-vs-export-sheet.png` (left preview, right export), `report.json`, `verify.txt`.
Unit tests: `preview/__tests__/outlineStroke.test.ts` (22).

NOT done / limits:
- Mixed-direction text (Latin inside Arabic) still uses the ring.
- Gradient fill with character stagger is broken in the live preview even with no outline (only the first unit's box paints). Pre-existing, not caused by this work, not fixed; those cases are excluded from the checks.
- Firefox and WebKit were not run (not installable here).

## 2a. Simple Mode: overlap after a manual headline drag

Two root causes, both reproduced in the real modal with the real mouse (`harness/journey/text4-simple.mjs`):
1. `useDesignCollisions.findStage()` took the first `[aria-label^="Move "]` element. After a design is added, that element is a button outside the stage, so no stage was found and design collisions were never measured. It now skips buttons and walks up to the element with the aspect ratio.
2. `design-collision` was report-only (`fixable: false`) and layers with `placementSource: 'manual'` are skipped by `mayAutoCorrect`.

Fix: `preview/placement/designCollisionFix.ts` plans the smallest shift that clears the design (candidates aligned to the obstacle edges, 2.5% frame margin, 1.2% gap, cost cap 0.5 of the diagonal). `correctionFor` handles `design-collision`. A layer the customer placed by hand is never moved silently: "Apply all safe corrections" opens a preview (grey = design, red dashed = now, green = after) with "Move it" and "Keep my placement", and an Undo after applying (the provider's own history, one step). Locked layers are never moved.

Verified (journey, real clicks): the headline overlapped the design's third bullet (worst 40% of the smaller line); Apply-all showed the preview and nothing moved; "Move it" moved the headline 44.9 px up (stage-relative, 9% of the 507 px frame) and the overlap was 0 at all four sampled times (0.55, 0.65, 0.75, 0.85) with the headline inside the frame; the panel no longer lists the headline collision; Undo restored the headline to 0.0 px of its start and the overlap returned (40%); "Keep my placement" left it unmoved. 14 of 14 steps OK (`evidence/text4/simple/text4-simple-short.json`, `8-preview-of-move.png`).
Unit tests: `designCollisionFix.test.ts`, `designCollision.test.ts` (placement suite 120 of 120).

NOT done: two other design collisions remain listed in that scenario (the offer text over a picture, and the website text over a design bullet). They are reported as before but `fixable: false`: no clearing position exists inside the margin and cost cap. Only the headline collision the task named is proven fixed.

## 2b. Step 1 "No logo found yet"

Cause (reproduced): after discovery, auto-import moves the best logo and photos from `discoveredAssets` to the asset library, but "Ready for your video" counted only `discoveredAssets`, so it read 0 right after a successful find. Fix: `guided/foundAssetCounts.ts` counts discovered plus library logos (deduped by URL) plus the research logo; the card logo falls back to the library's primary logo; the copy is now "No logo found on the website" with an "Add a logo in Advanced Editing" action. Verified in the real UI: the journey now shows "Logos 1 / Photos 3" after discovery. 5 unit tests.

## 3. Picture-in-picture from a local file

Finding: a live blob URL exports fine (11 checks below). The failure is a dead blob URL (revoked, or from another page, for example a restored project): the web renderer waited 28 s and failed with an opaque "delayRender ... Extracting frame" error. Reproduced.
Fix (`preview/localVideoFiles.ts`, `webExport.ts`, `guided/VideoLayersPanel.tsx`, `DemoPersonalizeProvider.tsx`): the panel registers the chosen File with its URL; before every export, blob layers are probed; a dead URL is re-made from the kept File for that export only and revoked in `finally`; if the File is unknown the export is refused at once with a message naming the clip; the kept URLs are freed when the editor unmounts.
Verified in real Chromium MP4 exports (`harness/ml/vlayers-blob.mjs`, `evidence/text4/pip/vlayers-blob-report.json`), 11 of 11: changed-pixel box 1152,648 to 1728,972 equals the expected 576 x 324 window (live and revoked cases); nothing before the start or after the end frame; trim from second 4 matches the source (out 84 vs 88, untrimmed would be 19); unmuted shows the 700 Hz tone (relative 1.0), muted 0, main-only 0; no File-backed URL left after the live export (1 before, 1 after) and 0 after the revoked-URL export; unknown dead blob refused in 7 ms. Unit tests: `localVideoFiles.test.ts` (6).
Notes: `@remotion/web-renderer` and mediabunny keep their own small worker blob URLs after an export; the leak check counts File-backed URLs only. The GIF export path uses `exportPersonalizedGif` and goes through the same preparation (the wrapper runs before the branch). Not verified: Firefox and Safari; a project reopened after a reload still needs the file chosen again (the message says so).

## Proposed matrix row changes (not applied)
- TYP-002 / TYP-004 (outline): true stroke now covers word-entrance, stagger, RTL, justified and CTA text; remaining ring: mixed-direction text.
- COL-008 (design collision): now measured with the real stage and correctable through Apply-all with a preview and undo, including hand-placed layers by consent.
- Simple step 1 copy: fixed (found-asset counts include the library).
- MED-010 / MED-011 (picture-in-picture): local-file clips export; dead blob URLs are recovered or refused with a clear message; URLs are released.

## Checks run
`npx eslint --quiet` on every changed source file: clean. `npm run check:docs`: up to date. `npx vitest run src/features/personalization`: 602 of 603 files and 6091 of 6102 tests passed on the last full run (the 3 failures of the first run were two tests that pinned the old ring structure, updated in `outlineUnderlay.test.tsx`, plus a timing-sensitive `libraryAnimationsPanel` test that passes alone, 7 of 7). The vite dev server on 5344 was stopped.
