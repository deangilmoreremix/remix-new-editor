# Slice final33: masonry canvas cards (border, box-shadow, url() background, filter, text rounding) and non-ASCII batch download names

Base `e35e8d77b`. Remotion stays 4.0.540. Real Chromium (port 5443, Chrome for Testing 158), preview screenshot vs `captureCompositionFrame`, mismatch = summed RGB difference > 40, whole frame (same metric as final25 to final28). Export-only for Task A (the preview markup is unchanged). Evidence: `evidence/final33/` (`variants-0.8.txt`, `masonry-default.txt`, `masonry-real0.8.txt`, `download-before.json`, `download-after.json`).

## Task A. rve-masonry-gallery: the canvas card path now draws borders, box-shadows, url() backgrounds and CSS filters

### What was implemented (`MasonryCardsCanvasExport.tsx`, pure helpers in new `richCardCanvas.ts`)
- **Border**: uniform solid colour, per-side widths (even-odd ring between the border box and the padding box, inner radius = radius - width). A dashed / two-coloured / border-image border still falls back.
- **Outer box-shadow** (a list, spread, offset): canvas shadow from a copy of the shape drawn outside the bitmap, with the box interior clipped out (CSS paints no shadow under the box). A CSS blur radius B and a canvas `shadowBlur` S are the same Gaussian (sigma = B / 2 = S / 2), so the value passes through scaled to device pixels (`canvasShadowBlur`). The CARD's own shadow is cast on the main bitmap under the card transform, outside the card's rounded mask (inside the layer it would be cut off). Inset shadows fall back.
- **url() background**: one layer, `background-size` cover / contain / auto / px / %, `background-position` % / px, `background-repeat` (tiles), `background-origin` / `-clip` border-box / padding-box, clipped to the rounded box; the picture is loaded and awaited through the existing `delayRender` list. Gradient + url layers, `space` / `round` fall back.
- **CSS filter**: the element (itself and its children) is painted as a group on its own bitmap under the same transform and drawn through `ctx.filter`; lengths in `blur()` / `drop-shadow()` are scaled to device px. grayscale / sepia / saturate / hue-rotate / brightness / contrast / invert / opacity / blur / drop-shadow; `url(#id)` falls back. A blur / drop-shadow on the card itself (would be cut by its mask) falls back.
- **Local text-top rounding for scaled stages** (`textTopDelta`, mode `stage` default / `card` / `off`): the text block's top is rounded to a whole local pixel in the stage's space (`snapDeltaY`, the same rule as `localSnap.ts`). Only active when the stage is scaled (k != 1), so the default layout is untouched.
- Harness-only hooks: `setMasonryRichCardsEnabled(false)` (= the earlier fall-back rule, for before / after in one build), `setMasonryTextSnapMode`.

### How it was verified in real layouts (not a temporary hook)
Scenes are always full frame (a scaled stage never happens for a scene), but the SAME design placed as an on-screen design layer (`applyDesignTemplate(..., 'overlay')`, then the layer's size control `layer.scale`) goes through `toBox` -> `RveDesignStage` with a scaled stage. All numbers below are through the real `PersonalizationComposition`, Player and `captureCompositionFrame`, layer scale 0.8 (stage scale 0.8). `harness/q33-designs.tsx` registers six harness-only overlay designs built from the product's own `MasonryGallery` + `RveDesignStage` + `BrandMediaFill` with one card kind each (border: two bordered boxes incl. unequal widths; shadow: stacked shadows with spread; urlbg: card `background: url() center / cover` plus a `contain` child with % position; filter: grayscale+contrast / brightness+saturate+hue-rotate / blur+sepia / drop-shadow; all: combination) and the label text. Harness: `q33-cmp.mjs`, `q33-runall.sh`, `q33-summarize.py`; `audit.tsx` takes an optional `overlay: { scale }`.

Worst frame % of the whole frame over frames 12, 15, 18, 21, 24, 27, 30 and settled 60; **before** = earlier rule (the card falls back to the DOM path), **after** = canvas path:
| variant | 16:9 | 9:16 | 1:1 | 4:5 | 4:3 | 21:9 |
|---|---|---|---|---|---|---|
| border | 1.12 -> 0.49 (f21) | 1.15 -> 0.43 (f60) | 1.50 -> 0.97 (f27) | 1.51 -> 0.89 (f60) | 1.38 -> 0.94 (f21) | 0.95 -> 0.63 (f21) |
| shadow | 0.64 -> 0.42 (f15) | 0.46 -> 0.21 (f60) | 0.65 -> 0.42 (f24) | 0.66 -> 0.38 (f21) | 0.63 -> 0.40 (f21) | 0.58 -> 0.42 (f21) |
| urlbg | 42.18 -> 1.22 (f24) | 41.78 -> 1.24 (f24) | 40.42 -> 1.75 (f30) | 41.18 -> 1.27 (f60) | 41.45 -> 1.34 (f21) | 42.80 -> 0.78 (f21) |
| filter | 0.78 -> 0.46 (f21) | 0.75 -> 0.28 (f60) | 1.13 -> 0.86 (f60) | 1.22 -> 0.66 (f60) | 1.06 -> 0.86 (f21) | 0.71 -> 0.56 (f21) |
| all | 29.31 -> 0.97 (f24) | 29.13 -> 1.16 (f30) | 28.23 -> 1.56 (f30) | 28.65 -> 1.19 (f18) | 28.77 -> 1.36 (f30) | 29.67 -> 0.84 (f21) |

fallback reports: before 240, after 0

Reading it: the border / shadow / filter kinds fall from 0.5 to 1.5 % to 0.2 to 1.0 %. **The url() background case was far off in the export before** (on the DOM path the export differs from the preview by 28 to 43 % of the frame; the cause on that path was not diagnosed, the canvas path replaces it); it now draws and sits at 0.8 to 1.75 %. 1:1 is the weakest ratio (urlbg f30 1.75, all f30 1.56, border 0.97): the residue is the 1 px resampling lines of a hard-edged checkerboard test picture (diff image), a worst case that real photographs do not have; tile placement snapped to whole local pixels was tried and changes nothing (1.75 -> 1.74), so it is not in the code.

**Text rounding result (honest): no measurable effect.** `stage` / `card` / `off` on the plain variant at 16:9 (stage 0.8, frames 12..30 + 60) and 9:16 (stage 0.55 and 0.9): identical numbers in all three modes (both the whole-frame figure and a crop around the label text: pixels > 40 and mean abs difference). The computed shift is real (-0.19 local px at 16:9 f16) but at a layer scale <= 1 it is at most 0.5 x scale device px and Skia places an axis-aligned baseline on whole device pixels, so it almost never crosses a pixel boundary. The rule can only matter for a stage scaled UP (k > 1; the final28 social-reel case), which the layer size control cannot produce (`toBox` clamps layer.scale to <= 1). It is therefore implemented (and mode `stage` is on by default, harmless), but this slice cannot claim a mismatch gain from it.

### Regression: the default layout
`rve-masonry-gallery` as a scene (no scaled stage), every 6th frame of 0..110 at the 6 ratios, before (earlier rule) vs after: worst frames identical, **maximum per-frame increase 0.00** (limit 0.05): 16:9 f30 0.85, 9:16 f24 0.74, 1:1 f24 0.98, 4:5 f18 0.87, 4:3 f30 0.92, 21:9 f30 0.90 (same values as final28 for the ratios it reported). The real adapter as a layer at 0.8 (plain brand content): before = after at all 6 ratios, worst 16:9 0.67, 9:16 0.60, 1:1 0.92, 4:5 0.80, 4:3 0.69, 21:9 0.61 (f60).

### Tests
`templates/__tests__/richCardCanvas.test.ts` (28 cases): border parse, box-shadow parse and geometry, blur relation, url() parse (data: URLs), background tile / repeat, filter scaling, `unpaintableRich` decisions.

### NOT done (Task A)
- Chromium only; frames 12..30 step 3 + settled (not every frame); stage scale 0.8 only for the 6-ratio table (text rounding probed at 0.55 / 0.8 / 0.9).
- Still falling back (kept on purpose): inset box-shadow, dashed / dotted / two-coloured borders, border-image, transform on a child, clip-path, mix-blend-mode, text-decoration, several background layers, radial / conic gradients, url filters, blur or drop-shadow on the card itself, `background-repeat: space / round`.
- A card-level border is implemented (the card element goes through the same code) but the product's adapter never sets one; only child elements were exercised in real layouts. Card-level shadow likewise (code path in `paintCardShadows`, unit-level only).
- Residual 1.0 to 1.75 % on 1:1 for the hard-checker picture variants (above).
- The text rounding gives no measured gain (see above).

### Proposed matrix wording (NOT applied to `matrix-rows.json`)
- rve-masonry-gallery: "canvas cards also draw borders, outer box-shadows, url() backgrounds (size / position / repeat) and CSS filters (grayscale, sepia, saturate, brightness, contrast, hue-rotate, blur, drop-shadow); verified as a scaled on-screen layer at 6 ratios: worst 0.4 to 1.75 % (was 0.5 to 1.5 % on the DOM path, and 28 to 43 % for url() backgrounds); default layout unchanged (max per-frame change 0.00). Still DOM path: inset shadows, dashed borders, clip-path, blend modes, several background layers."

## Task B. Non-ASCII batch download names

### What actually happens in Chromium (measured, `harness/q33-download.mjs`, `evidence/final33/download-before.json`)
A blob download through `<a download="NAME">` in Chrome for Testing 158 (Playwright, `suggestedFilename` and the saved file): `Cafe.mp4`, `a b.mp4`, `row-001-cafe.mp4` are kept; **any** non-ASCII character gives the name `download` (no extension): `Café.mp4`, `é.mp4`, `北.mp4`, `abc-北.mp4`, `مطعم الأصالة.mp4`, `北京烤鸭店.mp4`, `Café Münchën.mp4` all became `download`. So Unicode cannot be kept in `a.download`.

### Where batch names are produced
- `localAI/batch/overlayBatchNaming.ts` `batchFileNames` (batch overlay video panel, `a.download = nameOf(job)`): kept Unicode letters (`safeFileStem`) -> `download` in the browser, all rows the same name.
- `BatchSpeechPanel` / `BatchTalkingPhotoPanel`: `label.replace(/[^\w-]+/g, '_')` -> an all-non-ASCII name became `_.wav` / `_.webm` (every row the same).
- `bulkZipExport.ts` `fileNameFor` (ZIP entries): `slug` dropped every non-ASCII letter ("video" for an Arabic name, only the row number kept the entries apart); the archive name `namePrefix` was used raw.
- Not affected: `downloadWebExportBlob` callers (`personalized-<time>...`, ASCII), caption / still names.

### What changed (new `shared/personalization/downloadFileName.ts`)
- `asciiFileStem`: ASCII input is returned exactly as before (`safeFileStem`); Latin accents fold to base letters (Café Münchën -> `Cafe-Munchen`, ß -> ss, Æ -> Ae, ø -> o, ł -> l); a letter of any other script (Arabic, CJK, Cyrillic, Thai, Greek ...) is replaced by a 6 character FNV-1a hash of the whole NFC name, so different names get different files and the same name always the same stem: `مطعم الأصالة` -> `video-9rtr68`, `北京烤鸭店` -> `video-7i5gje`, `Café 北京` -> `Cafe-<hash>`. The hash survives a length limit.
- `uniqueStems`: repeats get `-2`, `-3`, and a suffixed name never takes a name that is itself in the batch (`Acme, Acme, Acme-2` -> `Acme, Acme-3, Acme-2`; before it produced two `Acme-2`).
- `batchFileNames` uses both (`safeFileStem` is still exported unchanged); the two speech / talking-photo panels use `underscoreFileStem` (the old `[^\w-]+ -> _` rule for ASCII) + `uniqueStems` across the batch (two identical ASCII labels now get `_2` instead of a browser-numbered duplicate); `exportBatch` makes a non-ASCII `namePrefix` an ASCII archive name; ZIP entry names now keep letters of any script (`row-001-سباكة-النور.mp4`; UTF-8 entry names never go through `a.download`), ASCII names unchanged (existing test `row-005-cafe-bar-uni.mp4`).

### Real Chromium check (`harness/q33-download-real.mjs`, `evidence/final33/download-after.json`)
The product's own `batchFileNames` + `downloadWebExportBlob` with 3 non-ASCII names, one repeated, and one ASCII: asked `مطعم الأصالة`, `北京烤鸭店`, `Café Münchën`, `مطعم الأصالة`, `Smith & Sons Plumbing`; names passed to `a.download` and saved by Chromium (identical): `video-9rtr68.mp4`, `video-7i5gje.mp4`, `Cafe-Munchen.mp4`, `video-9rtr68-2.mp4`, `Smith-Sons-Plumbing.mp4`; on disk 5 distinct files of 5 (before: `download` for each non-ASCII name).

### Tests
`__tests__/downloadFileName.test.ts` (ASCII identity over 7 inputs, accents, 5 scripts, stable hash, NFC/NFD, length, uniqueness), `overlayBatchNaming.test.ts` (+5 cases: accents, Arabic / CJK / Cyrillic, duplicates, pattern, suffix collision), `bulkZipExport.test.ts` (+2: Unicode ZIP entries, ASCII archive name). Existing ASCII expectations unchanged.

### NOT done (Task B)
- The names of non-Latin businesses are a hash, not a transliteration (no transliteration library added, no dependency). The business name itself is still shown in the UI and in `manifest.json` / `error-report.csv`.
- Only Chromium was tested for the download name behaviour; Firefox and Safari keep Unicode `a.download` names, they get the ASCII name too.
- ZIP entry names in Unicode were checked at unit level (entry name equality), not by extracting with several operating systems' tools.
- The panels' names are computed per click from the live job list (stable while the batch is unchanged).

### Proposed matrix wording (NOT applied)
- EXP / BAT download names: "batch download file names are ASCII (accents folded, other scripts a stable 6 character hash, repeats numbered, never reusing a name in the batch) because Chromium saves any non-ASCII `a.download` name as `download` (measured, Chrome for Testing 158); ASCII names unchanged; ZIP entries keep Unicode letters; verified with 3 non-ASCII names in real Chromium: 5 distinct files of 5".
