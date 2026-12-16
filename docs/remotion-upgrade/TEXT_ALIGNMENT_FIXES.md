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
