# Final implementation report

## Scope statement (read first)
This change set delivers the **P0 text-layout correction** and part of the audit. It does **not** deliver the full 25-phase specification. Phases 8–16 and 18 and most of Phases 3, 6, 7 and 20 are NOT_STARTED. See `IMPLEMENTATION_TRACKER.md` and `BLOCKERS.md`. Nothing below is claimed beyond the evidence listed.

## What was broken (root causes, reproduced in real Chromium)
See `TEXT_ALIGNMENT_ROOT_CAUSES.md`. In short: text boxes were sized with a 0.55-em-per-character estimate; selection boxes/scrims used a flat 1.15 line height while rendering used 1.08–1.25 per role; the browser re-wrapped text inside nowrap boxes differently from the editor; end-card fonts were fixed fractions of height; caption placement and offset transforms shared one element.

## What was corrected
- New shared engine `preview/textLayout.ts` (measure, wrap, shrink, balance, grapheme-split, cache with invalidation on font load). Layout lines are drawn explicitly (one nowrap row each), so preview, editor stage and export use the same breaks.
- `presets.ts` `toBox` uses it; `overlayGeometry.ts` uses the same measured box and role line heights.
- End card fitted via `preview/endCardFit.ts`.
- Horizontal alignment (left/center/right/justify/start/end handling), vertical anchor and max-lines on text layers, optional and backward compatible; RTL direction.
- `CaptionsLayer.tsx` placement vs offset transforms separated.
- Font load invalidates cached layouts (`templates/brandFont.ts`).

## Evidence (actual runs)
- Real Chromium harness (`harness/run.mjs`): text runs outside frame, baseline -> after: long-916 5->0, url 1->0, endcard-916 7->0; others 0->0. Images in `evidence/`.
- Preview vs export still parity (`evidence/preview-vs-export-parity.txt`): left/right edges within 1-5 px; vertical deltas are line-box vs ink.
- Performance (`evidence/perf.json`): cold layout 0.52 ms, cached 3.5 us.
- Tests: remix-new-editor personalization suite 532 files / 5,463 passed, 0 failed (before final RTL regex tweak; textLayout/textStyle re-run after: pass). OpenHiggsBolt personalization suite: 375 files / 4,200 passed, 2 skipped, 0 failed.
- `eslint src` clean and `npm run build` succeeded in remix-new-editor; `check:docs` up to date. OpenHiggsBolt: no repo ESLint v9 config exists, so lint could not be run there; `tsc --noEmit` shows no errors in personalization files.

## Not done / blockers
- Cross-layer collision reflow (long business name still overlaps headline stacked below it).
- No MP4 decode, audio sync, batch runs, other aspect ratios (1:1, 4:5, 4:3, 21:9), animation/transition/effect/shape/Lottie/audio/caption-feature work, catalog-wide template verification.
- Official `fitText` family not used (equivalent `layoutText` instead); `@remotion/rounded-text-box` not installed; remotion.dev docs not fetched.
- Docs and harness live only in remix-new-editor.

## Counts
Matrix rows: 30 (see `REMOTION_FEATURE_MATRIX.json`). Template/catalog counts, export-verified template counts, batch metrics and AI-request counts: **not measured**. No code path added here calls any AI generation endpoint.

## Repositories
- remix-new-editor: branch `claude/stoic-mendel-5dps8c` -> PR against `develop`.
- OpenHiggsBolt: branch `claude/stoic-mendel-5dps8c` -> PR against `main`.
Not deployed. Remaining release steps: human review, Netlify deploy preview.
