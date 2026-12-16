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
