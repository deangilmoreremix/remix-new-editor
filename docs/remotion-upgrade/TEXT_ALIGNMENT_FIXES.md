# What changed

**Single source of truth:** `preview/textLayout.ts` → `layoutText()` returns font size, lines, line count, block size, overflow and warnings. `presets.ts` `layerTextLayout()` feeds it the layer's real font stack, weight, style, tracking and role line height; `toBox`, the composition, the editor stage, `layerBoxMetrics` (scrims, collisions, selection box) and the end card all read it.

* Measures with `@remotion/layout-utils` `measureText`; falls back to the historical per-character estimate (and **no** font reduction) where no layout exists (jsdom, SSR), so tests and saved projects are unchanged there.
* Font is reduced (floor 55%) until the longest unbreakable run fits the box and `maxLines`/available height hold; lines are balanced; breaks follow browser rules (whitespace, after hyphens, dictionary breaks for CJK/Thai); a still-too-long run is split by grapheme (never mid-emoji).
* **The composition and the editor stage draw the layout's own lines** (one nowrap row each), so the browser cannot re-wrap differently from the layout that sized the box. This is what makes preview, stage and export agree.
* New optional layer fields `textAlign` (left/center/right/justify/start/end), `verticalAlign` (top/middle/bottom), `maxLines`, normalized by `normalizeLayer`; inspector controls beside the Font select.
* End card: name, contact, address and CTA are fitted with the same engine.
* Captions: placement and manual offset no longer share one `transform`.
* RTL: `direction: rtl` on right-to-left text layers.

## Backward compatibility
New fields are optional; absent = previous behavior. Box *width* keeps its historical formula (measurement only widens it), so a short name in a left-margin column is still clamped and left-aligned exactly as before — an earlier iteration used tight boxes and was caught shifting such text ("Acme" moved from x=38 to x=72 in the baseline comparison). Where no browser layout is available nothing changes. Tests that encoded the old 1.15 height were updated (`overlayGeometry.test.ts`, one fixture in `layoutQualityIntelligence.test.tsx`, `captionsLayer.test.tsx` for the new transform structure).

## Known deviations from the brief
* Official `fitText`/`fitTextOnNLines`/`fillTextBox` are not called; `layoutText` provides the equivalent on `measureText`.
* Anchors (nine-point), letter/paragraph spacing, case transforms, outline/shadow/background controls, rotation-aware layout and "align/distribute" editor actions were **not** built.


## Text/text collision reflow (follow-up)
- `preview/placement/textReflow.ts` `reflowTextCollisions(input)`: on the MEASURED boxes, text layers visible at the same time that overlap are separated. Locked, hand-placed and non-auto-placeable layers are fixed obstacles; the later (lower) layer moves down or up (smaller move inside the safe area wins), then shrinks (to 80%) if neither fits; unresolved layers are left for the quality check. Non-colliding layers are never touched.
- Runs as the last pass of `recommendPlacement` (so "Fix"/"Apply recommended" use it) and automatically in `useLayoutQuality` when the copy, layout or shape changes (no subject zone needed). Moves are stored as `placementSource: 'recommended'`.
- `quality.ts` text-overflow line count now uses the measured line count.
- Real Chromium (`harness/run.mjs`, overlay lines drawn on top of each other): long-169 2 -> 0, long-916 6 -> 0; short and medium unchanged at 0. Images: `evidence/reflow-long-*-export.png`.
- jsdom unit tests (`placement.test.ts`, "text reflow") use the estimated path; they check no-op on clean layouts, overlap removal in 16:9/9:16/1:1/4:5, and that locked/manual layers never move.


## Caption and CTA collision reflow (follow-up)
- **CTA pill geometry was wrong.** The pill is text + `1.1em` side padding + `0.4em` top/bottom padding, but its box was text-sized and the label was drawn `nowrap`: in 9:16 a long label produced a pill 1,834 px wide on a 1,080 px frame (left edge at -377). Now `layerTextLayout` reserves the pill padding (max two lines by default), `toBox` returns the pill rect, and the composition and editor draw the measured rows. Pill vs box in real Chromium: 16:9 box 718,821 485x84 vs pill 715,820 490x85; 9:16 pill 46..1034 (inside the frame), two lines.
- **Transform pivot.** Text/CTA wrappers run from the layer top to the bottom of the frame, so entrance/looping scale (pulse, pop) pivoted far below the layer. They now pivot on the layer's own centre (`transformOrigin`).
- **Captions are kept off layers automatically.** `captions/captionReflow.ts` `clearCaptions` runs at draw time (a pure function of the settings, nothing is stored) for both Studio captions and plain caption lines: if the default band would cover a layer visible at the same time, the captions are drawn at the nearest clear height. Never applied when the customer dragged them, set an offset or turned `keepClear` off; unchanged when no clear height exists.
- Studio caption bands are now measured with the same canvas font the captions are drawn with (`captions/studioMeasure.ts`, shared with `StudioCaptionLine`) instead of a 0.55 em estimate. The plain-caption band uses the caption's own font stack, weight, casing and size; its top/bottom matched the drawn element exactly in Chromium (16:9 0.781-0.930, 9:16 0.558-0.930).
- Real Chromium, caption lines over overlay text/CTA: 16:9 1 -> 0. **9:16 stays at 4**: five-line caps captions take 37% of the frame and no clear height exists next to a headline, offer and CTA, so they are left where they are (the quality check keeps reporting it). That is a content-fit limit, not a fixed case.


## Text vs logo / picture collision reflow (follow-up)
- **Layout box vs ink box.** A measured text box keeps its legacy (wider) width for back-compat and alignment, so a headline "overlapped" pictures that its glyphs never touched. `layerBoxMetrics` now also returns `inkLeftPx`/`inkWidthPx` (widest line, placed by the layer's alignment; the whole pill for CTAs). The placement engine's `boxOf`, the caption blockers and `intelligence/textCollision.ts` use the ink extent.
- `preview/placement/collisions.ts`: `collidingLayerIds` finds drawn layers (text or image, not designs or subject-cover layers) that coexist in time and overlap by >= 1% of the smaller box (the quality check still reports at 15%). `reflowCollisions` runs the placement search and keeps only moves for layers that take part in a collision. Locked and hand-placed layers are never moved. Moves are stored as `placementSource: 'recommended'`.
- The overlap cost in `scoreCandidate` now has a fixed +12 so slivers of overlap are not accepted.
- Runs automatically in `useLayoutQuality` when the copy, layout, shape or image set changes (no marked subject needed). Effect on saved projects: a project whose auto-placed layers already overlapped is rearranged the next time it is opened; locked and manual layers are untouched.
- Real Chromium (`ov.mjs`: 5 layouts x 4 aspect ratios x short/long name, measured geometry): text/image overlap pairs 22 -> 0, and only colliding layers moved. Harness cases `img-prod-169`, `img-svc-169`, `img-logo-11`, `img-prod-916`: overlay-line overlaps 1 -> 0 in 9:16, 0 -> 0 elsewhere. Evidence: `evidence/pic-img-*-export.png`.
- Short names also had default-layout collisions that this fixes (product-showcase 16:9 picture over headline/offer, 1:1 logo over headline, service-promotion 9:16 headline/tagline, branded-ending logo over name).
- Unit tests: `placement.test.ts` "automatic collision reflow" (4 tests) and the ink-extent block in `textLayout.test.ts` run in jsdom on estimated widths; the measured proof is the Chromium run above.
